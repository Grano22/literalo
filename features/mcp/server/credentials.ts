import type { Database } from "bun:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

export const kinds = [
  "Project",
  "Feature",
  "Ticket",
  "Discussion",
  "Comment",
] as const;
const permissions = kinds.flatMap((kind) => [kind + ":read", kind + ":write"]);
const grant = z.object({
  name: z.string().trim().min(1).max(100),
  projects: z.union([z.literal("*"), z.array(z.uuid()).min(1).max(100)]),
  scopes: z
    .array(z.string().refine((scope) => permissions.includes(scope)))
    .min(1)
    .max(10),
  days: z.number().int().min(1).max(90).default(30),
});
type Grant = z.output<typeof grant>;
/** `key` is the registration in use. It may lead to another account. */
export type Principal = Grant & { id: string; owner: string; key?: string };
type Row = { id: string; owner: string; grant: string; expires: number };
type Registered = Row & { alias: string | null };
type Token = Row & { name: string; capacity: number };

const settings = z.object({
  enabled: z.boolean(),
  scopes: grant.shape.scopes,
  all: z.boolean(),
  days: grant.shape.days,
});
const initial: z.output<typeof settings> = {
  enabled: false,
  scopes: kinds.map((kind) => kind + ":read"),
  all: false,
  days: 30,
};
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const secret = (prefix: string) =>
  prefix + "_" + randomBytes(32).toString("base64url");
const none = (status: number) => new Response(null, { status });
/** Harnesses choose this name in their address. Otherwise they reveal it. */
function agentName(request: Request) {
  const name =
    new URL(request.url).searchParams.get("agent") ||
    request.headers.get("user-agent")?.split(/[/ ]/)[0] ||
    "agent";
  return (
    name
      .replace(/[^\w .@-]/g, "")
      .trim()
      .slice(0, 60) || "agent"
  );
}

export function credentials(db: Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS service_accounts(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, digest TEXT NOT NULL UNIQUE,
    grant TEXT NOT NULL, expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS registration_tokens(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, digest TEXT NOT NULL UNIQUE,
    grant TEXT NOT NULL, expires INTEGER NOT NULL, capacity INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS registration_settings(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)`);
  // Accounts are only deactivated, because records name them as authors.
  // `source` is empty, token:<id>, oauth:<client> or renewed. `former` is the
  // registration an account no longer uses. `alias` is the account a
  // registration resumed. `seen` stays local.
  for (const column of [
    "source TEXT",
    "former TEXT",
    "alias TEXT",
    "seen INTEGER",
  ])
    if (
      !db
        .query(
          "SELECT 1 FROM pragma_table_info('service_accounts') WHERE name=?",
        )
        .get(column.split(" ")[0])
    )
      db.exec("ALTER TABLE service_accounts ADD COLUMN " + column);

  const byDigest = db.query<Registered, [string]>(
    "SELECT * FROM service_accounts WHERE digest=?",
  );
  const byId = db.query<Registered, [string]>(
    "SELECT * FROM service_accounts WHERE id=? AND expires>unixepoch()",
  );
  const touch = db.query(
    "UPDATE service_accounts SET seen=unixepoch() WHERE id=? AND (seen IS NULL OR seen<unixepoch()-60)",
  );
  const insert = db.query(
    "INSERT INTO service_accounts(id,owner,digest,grant,expires,source) VALUES(?,?,?,?,unixepoch()+?,?)",
  );
  const now = () => Date.now() / 1000;
  const principal = ({ id, owner, grant: body }: Row): Principal => ({
    ...grant.parse(JSON.parse(body)),
    id,
    owner,
  });
  function defaults() {
    const row = db
      .query<{ body: string }, []>("SELECT body FROM registration_settings")
      .get();
    return row ? settings.parse(JSON.parse(row.body)) : initial;
  }
  /** Gives an account a new way to sign in. The previous one stops working. */
  function renew(id: string, owner: string, key: string, source: string) {
    return db
      .query(
        `UPDATE service_accounts SET digest=?,
         source=iif(source IS NULL AND ?='renewed',NULL,?),
         former=iif(source LIKE 'token:%',digest,former),
         expires=unixepoch()+86400*json_extract(grant,'$.days')
         WHERE id=? AND owner=? AND alias IS NULL`,
      )
      .run(key, source, source, id, owner).changes;
  }
  const oauthDigest = (client: string, owner: string) =>
    digest(JSON.stringify(["oauth", client, owner]));

  function find(key: string): Principal | undefined {
    const row = byDigest.get(key);
    // Revoking either the registration or the account stops the agent.
    if (!row || row.expires <= now()) return;
    const account = row.alias ? byId.get(row.alias) : row;
    if (!account) return;
    touch.run(account.id);
    return { ...principal(account), key: row.id };
  }
  /** Account IDs are not secret, so this never adds permissions. */
  function resume(key: string, account: string) {
    const from = byId.get(key);
    const to = byId.get(account);
    if (!from || !to || to.alias || from.owner !== to.owner) return false;
    const [has, wants] = [principal(from), principal(to)];
    const within =
      wants.scopes.every((scope) => has.scopes.includes(scope)) &&
      (has.projects === "*" ||
        (wants.projects !== "*" &&
          wants.projects.every((id) => has.projects.includes(id))));
    if (within)
      db.query("UPDATE service_accounts SET alias=? WHERE id=?").run(
        from.id === to.id ? null : to.id,
        from.id,
      );
    return within;
  }
  /** One account per token and agent name, created by the first call. */
  const register = db.transaction((token: string, request: Request) => {
    const own = digest(token);
    const name = agentName(request);
    // Not a secret, so it only counts together with the token.
    const session =
      new URL(request.url).searchParams.get("session") ||
      request.headers.get("x-literalo-session");
    const key = digest(
      JSON.stringify(session ? [own, "session", session] : [own, name]),
    );
    if (db.query("SELECT 1 FROM service_accounts WHERE former=?").get(key))
      return;
    // A revoked or expired agent keeps its row and does not register again.
    if (byDigest.get(key)) return find(key);
    const row = db
      .query<Token, [string]>(
        "SELECT * FROM registration_tokens WHERE digest=? AND expires>unixepoch()",
      )
      .get(own);
    if (!row || !defaults().enabled) return;
    const source = "token:" + row.id;
    const { n } = db
      .query<{ n: number }, [string]>(
        "SELECT count(*) AS n FROM service_accounts WHERE source=? AND alias IS NULL",
      )
      .get(source)!;
    if (n >= row.capacity) return;
    const given = grant.parse(JSON.parse(row.grant));
    insert.run(
      crypto.randomUUID(),
      row.owner,
      key,
      JSON.stringify({ ...given, name }),
      given.days * 86400,
      source,
    );
    return find(key);
  });

  type Projects = () => Promise<{ id: string; title: string }[]>;
  async function owned(value: Grant["projects"], projects: Projects) {
    if (value === "*") return true;
    const known = await projects();
    return value.every((id) => known.some((project) => project.id === id));
  }
  const describe = (row: Row) => ({
    id: row.id,
    owner: row.owner,
    expires: row.expires,
    ...grant.parse(JSON.parse(row.grant)),
  });
  const invalid = () =>
    Response.json(
      { error: "Choose a name, projects and permissions." },
      { status: 400 },
    );

  return {
    defaults,
    /** Signed-in agents need `oauth` to check their access token. */
    async identify(
      request: Request,
      oauth: () => Promise<{ client: string; user: string } | Response>,
    ): Promise<Principal | Response | undefined> {
      const header = request.headers.get("authorization") ?? "";
      const match = /^Bearer ((lit|reg)_[\w-]{43})$/i.exec(header);
      if (match)
        return match[2].toLowerCase() === "lit"
          ? find(digest(match[1]))
          : register.immediate(match[1], request);
      if (!header) return;
      const signed = await oauth();
      return signed instanceof Response
        ? signed
        : find(oauthDigest(signed.client, signed.user));
    },
    resume,
    known: (client: string, owner: string) =>
      !!find(oauthDigest(client, owner)),
    get(id: string) {
      const row = byId.get(id);
      return row ? principal(row) : undefined;
    },
    /** Accounts of the owner, or of everyone for the administrator. */
    async manage(
      request: Request,
      owner: string,
      admin: boolean,
      projects: Projects,
    ) {
      const scope = [owner, Number(admin)] as [string, number];
      if (request.method === "GET")
        return Response.json({
          accounts: db
            .query<
              Row & { source: string | null; seen: number | null },
              [string, number]
            >(
              "SELECT * FROM service_accounts WHERE (owner=? OR ?=1) AND alias IS NULL ORDER BY rowid DESC",
            )
            .all(...scope)
            .map((row) => ({
              ...describe(row),
              agent: !!row.source,
              seen: row.seen,
            })),
          projects: await projects(),
          kinds,
        });
      if (request.method !== "POST") return none(405);
      const body = await request.json().catch(() => null);
      if (body?.revoke || body?.renew) {
        const id = z.uuid().safeParse(body.revoke ?? body.renew);
        if (!id.success) return none(400);
        if (body.revoke) {
          db.query(
            "UPDATE service_accounts SET expires=0 WHERE id=? AND (owner=? OR ?=1)",
          ).run(id.data, ...scope);
          return Response.json({ revoked: true });
        }
        const token = secret("lit");
        return renew(id.data, owner, digest(token), "renewed")
          ? Response.json({ id: id.data, token })
          : none(404);
      }
      const result = grant.safeParse(body);
      if (!result.success) return invalid();
      if (!(await owned(result.data.projects, projects))) return none(403);
      const token = secret("lit");
      const id = crypto.randomUUID();
      insert.run(
        id,
        owner,
        digest(token),
        JSON.stringify(result.data),
        result.data.days * 86400,
        null,
      );
      return Response.json({ id, token }, { status: 201 });
    },
    async registration(
      request: Request,
      owner: string,
      admin: boolean,
      projects: Projects,
      client: (id: string) => { name: string } | null,
    ) {
      if (request.method === "GET") {
        const id = new URL(request.url).searchParams.get("client");
        const asking = id ? client(id) : null;
        if (id && !asking) return none(404);
        const last = id ? byDigest.get(oauthDigest(id, owner)) : null;
        return Response.json({
          settings: defaults(),
          asking,
          previous: last?.alias ?? last?.id ?? null,
          accounts: db
            .query<Row, [string]>(
              "SELECT * FROM service_accounts WHERE owner=? AND alias IS NULL ORDER BY rowid DESC",
            )
            .all(owner)
            .map(describe),
          tokens: db
            .query<Token & { used: number }, [string, number]>(
              `SELECT t.*,(SELECT count(*) FROM service_accounts WHERE source='token:'||t.id AND alias IS NULL) AS used
               FROM registration_tokens t WHERE owner=? OR ?=1 ORDER BY rowid DESC`,
            )
            .all(owner, Number(admin))
            .map((row) => ({
              ...describe(row),
              capacity: row.capacity,
              used: row.used,
            })),
          projects: await projects(),
          kinds,
        });
      }
      if (request.method !== "POST") return none(405);
      const body = await request.json().catch(() => null);
      if (body?.settings) {
        if (!admin) return none(403);
        const next = settings.safeParse(body.settings);
        if (!next.success) return invalid();
        db.query(
          "INSERT INTO registration_settings VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
        ).run(JSON.stringify(next.data));
        return Response.json({});
      }
      if (body?.revoke) {
        const id = z.uuid().safeParse(body.revoke);
        if (!id.success) return none(400);
        db.transaction(() => {
          const { changes } = db
            .query(
              "DELETE FROM registration_tokens WHERE id=? AND (owner=? OR ?=1)",
            )
            .run(id.data, owner, Number(admin));
          if (changes)
            db.query(
              "UPDATE service_accounts SET expires=0 WHERE source=?",
            ).run("token:" + id.data);
        }).immediate();
        return Response.json({});
      }
      if (!defaults().enabled) return none(403);
      const result = grant.safeParse(body);
      if (!result.success) return invalid();
      if (!(await owned(result.data.projects, projects))) return none(403);
      const given = JSON.stringify(result.data);
      if (typeof body.client === "string") {
        if (!client(body.client)) return none(404);
        const key = oauthDigest(body.client, owner);
        const source = "oauth:" + body.client;
        const last = byDigest.get(key);
        const chosen = z
          .union([z.uuid(), z.literal("new")])
          .safeParse(body.account ?? last?.alias ?? last?.id ?? "new");
        if (!chosen.success) return none(400);
        const account = chosen.data;
        const approved = db
          .transaction(() => {
            if (last && last.id !== account)
              db.query(
                "UPDATE service_accounts SET digest='retired:'||id,expires=0 WHERE id=?",
              ).run(last.id);
            if (account === "new")
              return insert.run(
                crypto.randomUUID(),
                owner,
                key,
                given,
                result.data.days * 86400,
                source,
              ).changes;
            db.query(
              "UPDATE service_accounts SET grant=? WHERE id=? AND owner=?",
            ).run(given, account, owner);
            return renew(account, owner, key, source);
          })
          .immediate();
        return approved ? Response.json({}) : none(404);
      }
      const limits = z
        .object({
          valid: z.number().int().min(1).max(90),
          capacity: z.number().int().min(1).max(100),
        })
        .safeParse(body);
      if (!limits.success) return invalid();
      const token = secret("reg");
      const id = crypto.randomUUID();
      db.query(
        "INSERT INTO registration_tokens VALUES(?,?,?,?,unixepoch()+?,?)",
      ).run(
        id,
        owner,
        digest(token),
        given,
        limits.data.valid * 86400,
        limits.data.capacity,
      );
      return Response.json({ id, token }, { status: 201 });
    },
    everything: (owner: string, name: string): Principal => ({
      id: "person:" + owner,
      owner,
      name,
      projects: "*",
      scopes: permissions,
      days: 1,
    }),
  };
}
