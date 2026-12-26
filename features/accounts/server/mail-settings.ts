import type { Database } from "bun:sqlite";
import { createTransport } from "nodemailer";
import { z } from "zod";

const smtp = z.object({
  mode: z.literal("smtp"),
  host: z
    .string()
    .regex(/^[a-zA-Z0-9.:[\]-]+$/)
    .max(253),
  port: z.number().int().min(1).max(65535),
  user: z.string().min(1).max(512),
  password: z.string().min(1).max(4096),
  from: z
    .string()
    .max(512)
    .refine(
      (value) =>
        !/[\r\n]/.test(value) &&
        z
          .email()
          .safeParse((/^[^<>]+<([^<>]+)>$/.exec(value)?.[1] ?? value).trim())
          .success,
    ),
});
const schema = z.union([smtp, z.object({ mode: z.enum(["off", "mailpit"]) })]);
export type MailConfig = z.infer<typeof schema>;

export function envMail(): MailConfig {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } =
    process.env;
  if (process.env.LITERALO_MAILPIT === "1") return { mode: "mailpit" };
  if (!SMTP_HOST) return { mode: "off" };
  return smtp.parse({
    mode: "smtp",
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 587),
    user: SMTP_USER,
    password: SMTP_PASSWORD,
    from: SMTP_FROM,
  });
}
function mailpitPort() {
  return z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(process.env.LITERALO_MAILPIT_PORT ?? 1125);
}
export function smtpTransport(config: MailConfig) {
  if (config.mode === "mailpit" && Bun.env.NODE_ENV === "production")
    throw Error("Mailpit is development only");
  const dev = config.mode === "mailpit";
  const provider = config.mode === "smtp" ? config : undefined;
  return createTransport({
    host: dev ? "127.0.0.1" : provider?.host,
    port: dev ? mailpitPort() : provider?.port,
    secure: provider?.port === 465,
    requireTLS: !dev,
    ignoreTLS: dev,
    auth: provider
      ? { user: provider.user, pass: provider.password }
      : undefined,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

export function mailSettings(db: Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS mail_settings(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS mail_test(id INTEGER PRIMARY KEY CHECK(id=1), tested_at TEXT NOT NULL, ok INTEGER NOT NULL);
  `);
  const row = () =>
    db.query<{ body: string }, []>("SELECT body FROM mail_settings").get();
  const saved = (): MailConfig => {
    const value = row();
    return value ? schema.parse(JSON.parse(value.body)) : envMail();
  };
  const active = saved();
  const view = () => {
    const config = saved();
    const { mode } = config;
    const provider =
      mode === "smtp"
        ? {
            host: config.host,
            port: config.port,
            user: config.user,
            from: config.from,
          }
        : null;
    const test = db
      .query<{ tested_at: string; ok: number }, []>(
        "SELECT tested_at,ok FROM mail_test",
      )
      .get();
    const outbox = db
      .query(
        `SELECT count(*) AS total,
      count(*) FILTER(WHERE lease IS NULL AND due<=unixepoch()) AS ready,
      count(*) FILTER(WHERE lease IS NOT NULL AND due>unixepoch()) AS inFlight,
      count(*) FILTER(WHERE lease IS NULL AND due>unixepoch()) AS deferred,
      count(*) FILTER(WHERE attempts>0 AND lease IS NULL) AS retrying,
      count(*) FILTER(WHERE lease IS NOT NULL AND due<=unixepoch()) AS recoverable,
      min(queued_at) AS oldest,
      min(due) FILTER(WHERE lease IS NULL AND attempts>0) AS nextRetry
      FROM email_outbox`,
      )
      .get();
    return {
      mode,
      provider,
      activeMode: active.mode,
      source: row() ? "database" : "environment",
      restartRequired: JSON.stringify(active) !== JSON.stringify(config),
      allowMailpit: Bun.env.NODE_ENV !== "production",
      lastTest: test ? { testedAt: test.tested_at, ok: !!test.ok } : null,
      outbox,
    };
  };
  async function handle(request: Request) {
    if (request.method === "GET") return Response.json(view());
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const body = await request.json().catch(() => null);
    if (body?.action === "reset") {
      envMail();
      db.exec("DELETE FROM mail_settings");
    } else {
      const prior = saved();
      const parsed = schema.safeParse({
        ...body,
        password:
          body?.password ||
          (prior.mode === "smtp" ? prior.password : undefined),
      });
      if (
        !parsed.success ||
        (parsed.data.mode === "mailpit" &&
          Bun.env.NODE_ENV === "production")
      )
        return Response.json(
          { error: "Enter valid email delivery settings." },
          { status: 400 },
        );
      if (body.action === "save") {
        db.query(
          "INSERT INTO mail_settings VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
        ).run(JSON.stringify(parsed.data));
      } else if (body.action === "test" && parsed.data.mode !== "off") {
        const transport = smtpTransport(parsed.data);
        let ok = false;
        try {
          ok = await transport.verify();
        } catch {
        } finally {
          transport.close();
        }
        db.query(
          "INSERT INTO mail_test VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET tested_at=excluded.tested_at,ok=excluded.ok",
        ).run(new Date().toISOString(), Number(ok));
      } else return new Response(null, { status: 400 });
    }
    return Response.json(view());
  }
  return { active, handle };
}
