import { createHash } from "node:crypto";
import { SQL, S3Client } from "bun";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
export const targetSchema = z.object({
  database: z
    .url()
    .refine((value) =>
      ["postgres:", "postgresql:"].includes(new URL(value).protocol),
    ),
  namespace: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),
  // 32 random bytes. Turns on account sync for the global target.
  accountsKey: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional(),
  s3: z
    .object({
      endpoint: z.url().refine((value) => {
        const url = new URL(value);
        return (
          ["http:", "https:"].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          !url.search &&
          !url.hash
        );
      }),
      bucket: z.string().min(1),
      region: z.string().default("us-east-1"),
      accessKeyId: z.string().min(1),
      secretAccessKey: z.string().min(1),
    })
    .optional(),
});
export const configSchema = z.object({
  global: targetSchema.optional(),
  projects: z.record(z.uuid(), targetSchema).default({}),
});

export type SyncConfig = z.output<typeof configSchema>;
export type SyncTarget = z.output<typeof targetSchema>;
const safeDatabase = (value: string) => {
  const url = new URL(value);
  return url.protocol + "//" + url.host + url.pathname;
};
export type SyncSettings = ReturnType<typeof syncSettings>;
export function syncSettings(directory: string) {
  const db = new Database(join(directory, "workspaces.sqlite"));
  db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000");
  db.exec(
    "CREATE TABLE IF NOT EXISTS sync_settings(scope TEXT PRIMARY KEY, target TEXT)",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS sync_connection_tests(scope TEXT PRIMARY KEY, tested_at TEXT NOT NULL, postgres_ok INTEGER NOT NULL, s3_ok INTEGER, target_digest TEXT NOT NULL)",
  );
  const testFor = db.query<
    {
      tested_at: string;
      postgres_ok: number;
      s3_ok: number | null;
      target_digest: string;
    },
    [string]
  >(
    "SELECT tested_at,postgres_ok,s3_ok,target_digest FROM sync_connection_tests WHERE scope=?",
  );
  const fingerprint = (target: SyncTarget) =>
    createHash("sha256").update(JSON.stringify(target)).digest("hex");
  const file = process.env.LITERALO_SYNC_FILE;
  const raw = file ? readFileSync(file, "utf8") : process.env.LITERALO_SYNC;
  const defaults = configSchema.parse(raw ? JSON.parse(raw) : {});
  const rows = db.query<{ scope: string; target: string | null }, []>(
    "SELECT scope,target FROM sync_settings",
  );
  // A settings file is authoritative. Saved overrides stay stored but unused.
  const locked = !!file;
  const overrides = () => (locked ? [] : rows.all());
  const config = (): SyncConfig => {
    const merged = structuredClone(defaults);
    for (const { scope, target } of overrides()) {
      const value = target ? targetSchema.parse(JSON.parse(target)) : undefined;
      if (scope === "global") merged.global = value;
      else if (value) merged.projects[scope] = value;
      else delete merged.projects[scope];
    }
    return merged;
  };
  const active = config();
  const view = (projects: { id: string; title: string }[]) => {
    const saved = config();
    const overridden = new Set(overrides().map((row) => row.scope));
    const summarize = (scope: string, target?: SyncTarget) => {
      const test = testFor.get(scope);
      return {
        scope,
        lastTest: test
          ? {
              testedAt: test.tested_at,
              database: !!test.postgres_ok,
              s3: test.s3_ok === null ? null : !!test.s3_ok,
              matchesSaved:
                !!target && test.target_digest === fingerprint(target),
            }
          : null,
        source: overridden.has(scope)
          ? "database"
          : target
            ? "file"
            : "default",
        namespace: target?.namespace ?? "",
        accounts: !!target?.accountsKey,
        database: target ? safeDatabase(target.database) : "",
        s3: target?.s3
          ? {
              endpoint: target.s3.endpoint,
              bucket: target.s3.bucket,
              region: target.s3.region,
              accessKeyId: target.s3.accessKeyId,
            }
          : null,
      };
    };
    return {
      locked,
      projects,
      targets: [
        summarize("global", saved.global),
        ...projects.map((project) =>
          summarize(project.id, saved.projects[project.id]),
        ),
      ],
      restartRequired: JSON.stringify(active) !== JSON.stringify(saved),
    };
  };
  const editTarget = {
    scope: z.string(),
    database: z.string().max(4096),
    namespace: z.string(),
    accountsKey: z.string().optional(),
    s3: z
      .object({
        endpoint: z.string(),
        bucket: z.string(),
        region: z.string().default("us-east-1"),
        accessKeyId: z.string(),
        secretAccessKey: z.string(),
      })
      .optional(),
  };
  const change = z.discriminatedUnion("action", [
    z.object({ action: z.literal("reset"), scope: z.string() }),
    z.object({ action: z.literal("disable"), scope: z.string() }),
    z.object({ action: z.literal("save"), ...editTarget }),
    z.object({ action: z.literal("test"), ...editTarget }),
  ]);
  async function handle(
    request: Request,
    projects: { id: string; title: string }[],
  ) {
    if (request.method === "GET") return Response.json(view(projects));
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const result = change.safeParse(await request.json().catch(() => null));
    if (!result.success)
      return Response.json({ error: "Invalid settings." }, { status: 400 });
    const edit = result.data;
    const { scope } = edit;
    if (scope !== "global" && !projects.some((project) => project.id === scope))
      return new Response(null, { status: 404 });
    if (locked && edit.action !== "test")
      return Response.json(
        { error: "The server settings file controls these settings." },
        { status: 409 },
      );
    const write = db.query(
      "INSERT INTO sync_settings VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET target=excluded.target",
    );
    if (edit.action === "reset")
      db.query("DELETE FROM sync_settings WHERE scope=?").run(scope);
    else if (edit.action === "disable") write.run(scope, null);
    else {
      const saved = config();
      const previous =
        scope === "global" ? saved.global : saved.projects[scope];
      const s3 = edit.s3
        ? {
            ...edit.s3,
            secretAccessKey:
              edit.s3.secretAccessKey || previous?.s3?.secretAccessKey,
          }
        : undefined;
      const parsed = targetSchema.safeParse(
        locked
          ? previous
          : {
              database: edit.database || previous?.database,
              namespace: edit.namespace,
              accountsKey:
                scope === "global" && edit.accountsKey !== undefined
                  ? edit.accountsKey || previous?.accountsKey
                  : undefined,
              s3,
            },
      );
      if (!parsed.success)
        return Response.json(
          {
            error:
              "Enter a PostgreSQL connection URL, namespace, and complete S3 and account settings if enabled.",
          },
          { status: 400 },
        );
      if (edit.action === "test") {
        const { database, s3 } = await testConnection(parsed.data);
        db.query(
          `INSERT INTO sync_connection_tests VALUES(?,?,?,?,?)
          ON CONFLICT(scope) DO UPDATE SET tested_at=excluded.tested_at,postgres_ok=excluded.postgres_ok,
          s3_ok=excluded.s3_ok,target_digest=excluded.target_digest`,
        ).run(
          scope,
          new Date().toISOString(),
          Number(database),
          s3 === null ? null : Number(s3),
          fingerprint(parsed.data),
        );
        return Response.json(view(projects));
      }
      write.run(scope, JSON.stringify(parsed.data));
    }
    return Response.json(view(projects));
  }
  return { active, handle };
}

async function testConnection(target: SyncTarget) {
  const sql = new SQL(target.database, { max: 1, connectionTimeout: 4 });
  let database = false;
  try {
    await sql`SELECT 1`;
    database = true;
  } catch {
  } finally {
    await sql.close({ timeout: 1 }).catch(() => undefined);
  }
  let s3: boolean | null = null;
  if (target.s3) {
    s3 = false;
    try {
      const client = new S3Client({ ...target.s3, virtualHostedStyle: false });
      await client.list({
        prefix: "literalo/" + target.namespace + "/",
        maxKeys: 1,
      });
      s3 = true;
    } catch {}
  }
  return { database, s3 };
}
