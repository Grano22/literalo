import { Database } from "bun:sqlite";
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
export type Principal = Grant & { owner: string };
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function credentials(db: Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS service_accounts(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, digest TEXT NOT NULL UNIQUE,
    grant TEXT NOT NULL, expires INTEGER NOT NULL
  )`);
  return {
    identify(request: Request): Principal | undefined {
      const match = /^Bearer (lit_[\w-]{43})$/i.exec(
        request.headers.get("authorization") ?? "",
      );
      if (!match) return;
      const row = db
        .query<{ owner: string; grant: string }, [string]>(
          "SELECT owner,grant FROM service_accounts WHERE digest=? AND expires>unixepoch()",
        )
        .get(digest(match[1]));
      if (row)
        return { ...grant.parse(JSON.parse(row.grant)), owner: row.owner };
    },
    async manage(
      request: Request,
      owner: string,
      projectIds: () => Promise<{ id: string; title: string }[]>,
    ) {
      if (request.method === "GET") {
        const rows = db
          .query<{ id: string; grant: string; expires: number }, [string]>(
            "SELECT id,grant,expires FROM service_accounts WHERE owner=? ORDER BY rowid DESC",
          )
          .all(owner);
        return Response.json({
          accounts: rows.map((row) => ({
            id: row.id,
            expires: row.expires,
            ...grant.parse(JSON.parse(row.grant)),
          })),
          projects: await projectIds(),
          kinds,
        });
      }
      if (request.method !== "POST") return new Response(null, { status: 405 });
      const body = await request.json().catch(() => null);
      if (body?.revoke) {
        const id = z.uuid().safeParse(body.revoke);
        if (!id.success) return new Response(null, { status: 400 });
        db.query("DELETE FROM service_accounts WHERE owner=? AND id=?").run(
          owner,
          id.data,
        );
        return Response.json({ revoked: true });
      }
      const result = grant.safeParse(body);
      if (!result.success)
        return Response.json(
          { error: "Choose a name, projects and permissions." },
          { status: 400 },
        );
      const allowed = result.data.projects;
      if (allowed !== "*") {
        const owned = await projectIds();
        if (!allowed.every((id) => owned.some((project) => project.id === id)))
          return new Response(null, { status: 403 });
      }
      const token = "lit_" + randomBytes(32).toString("base64url");
      const id = crypto.randomUUID();
      db.query(
        "INSERT INTO service_accounts VALUES(?,?,?,?,unixepoch()+?)",
      ).run(
        id,
        owner,
        digest(token),
        JSON.stringify(result.data),
        result.data.days * 86400,
      );
      return Response.json({ id, token }, { status: 201 });
    },
  };
}
