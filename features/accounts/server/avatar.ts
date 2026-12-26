import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";

const limit = 256 * 1024;
const starts = (bytes: Buffer, at: number, text: string) =>
  bytes.toString("latin1", at, at + text.length) === text;
// The content decides the type. The declared type is ignored.
function imageType(bytes: Buffer) {
  if (starts(bytes, 0, "\x89PNG\r\n\x1a\n")) return "image/png";
  if (starts(bytes, 0, "\xff\xd8\xff")) return "image/jpeg";
  if (starts(bytes, 0, "RIFF") && starts(bytes, 8, "WEBP")) return "image/webp";
}
export function avatars(db: Database) {
  db.exec(
    `CREATE TABLE IF NOT EXISTS avatar(userId TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,type TEXT NOT NULL,content TEXT NOT NULL,version TEXT NOT NULL)`,
  );
  const version = db.query<{ version: string }, [string]>(
    "SELECT version FROM avatar WHERE userId=?",
  );
  return {
    version: (userId: string) => version.get(userId)?.version ?? null,
    async handle(request: Request, userId: string) {
      if (request.method === "GET") {
        const row = db
          .query<{ type: string; content: string }, [string]>(
            "SELECT type,content FROM avatar WHERE userId=?",
          )
          .get(userId);
        return row
          ? new Response(Buffer.from(row.content, "base64"), {
              headers: { "Content-Type": row.type },
            })
          : new Response(null, { status: 404 });
      }
      if (request.method === "DELETE") {
        db.query("DELETE FROM avatar WHERE userId=?").run(userId);
        return Response.json({ avatar: null });
      }
      if (request.method !== "POST") return new Response(null, { status: 405 });
      if (Number(request.headers.get("content-length")) > limit)
        return new Response(null, { status: 413 });
      const bytes = Buffer.from(await request.arrayBuffer());
      if (bytes.length > limit) return new Response(null, { status: 413 });
      const type = imageType(bytes);
      if (!type) return new Response(null, { status: 415 });
      const avatar = createHash("sha256")
        .update(bytes)
        .digest("hex")
        .slice(0, 16);
      db.query(
        "INSERT INTO avatar VALUES(?,?,?,?) ON CONFLICT(userId) DO UPDATE SET type=excluded.type,content=excluded.content,version=excluded.version",
      ).run(userId, type, bytes.toString("base64"), avatar);
      return Response.json({ avatar });
    },
  };
}
