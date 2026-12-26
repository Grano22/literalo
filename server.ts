import { Database } from "bun:sqlite";
import { Kysely, sql } from "kysely";
import { BunSqliteDialect } from "kysely-bun-sqlite";
import { Queue, Worker } from "bunqueue/client";
import { implement } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { contract, type Item } from "./packages/shared";
import { join } from "node:path";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";

const directory = process.env.LITERALO_HOME || join(homedir(), ".literalo");
mkdirSync(directory, { recursive: true, mode: 0o700 });
const database = new Database(join(directory, "workspace.sqlite"));
database.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inbox(id TEXT PRIMARY KEY, body TEXT NOT NULL, result TEXT NOT NULL);`);
type Result = "saved" | "conflict" | "pending";
type Row = { id: string; body: string };
const db = new Kysely<{ items: Row; inbox: Row & { result: Result } }>({
  dialect: new BunSqliteDialect({ database }),
});
const events = new EventTarget();
const queue = new Queue<string>("inbox", { embedded: true });
const lookup = (id: string) =>
  db
    .selectFrom("inbox")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
async function processMessage(id: string) {
  const changed = await db.transaction().execute(async (tx) => {
    const msg = await tx
      .selectFrom("inbox")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    if (msg.result !== "pending") return false;
    const x: Item = JSON.parse(msg.body);
    async function get(key: string | null): Promise<Item | undefined> {
      if (!key) return;
      const row = await tx
        .selectFrom("items")
        .select("body")
        .where("id", "=", key)
        .executeTakeFirst();
      return row && JSON.parse(row.body);
    }
    const old = await get(x.id),
      parent = await get(x.parent),
      source = await get(x.source ?? null);
    const valid =
      (old
        ? old.revision === x.revision &&
          old.parent === x.parent &&
          old.kind === x.kind &&
          old.source === x.source
        : x.revision === 0) &&
      (x.kind === "Project" ||
        parent?.kind === (x.kind === "Comment" ? "Discussion" : "Project")) &&
      (!x.source ||
        (source?.kind === "Discussion" && source.parent === x.parent));
    if (valid) {
      const body = JSON.stringify({ ...x, revision: x.revision + 1 });
      await tx
        .insertInto("items")
        .values({ id: x.id, body })
        .onConflict((c) => c.column("id").doUpdateSet({ body }))
        .execute();
    }
    await tx
      .updateTable("inbox")
      .set({ result: valid ? "saved" : "conflict" })
      .where("id", "=", id)
      .execute();
    return valid;
  });
  if (changed) events.dispatchEvent(new Event("change"));
}
new Worker<string>("inbox", async (job) => processMessage(job.data), {
  embedded: true,
  concurrency: 1,
});
async function recover() {
  for (const row of await db
    .selectFrom("inbox")
    .select("id")
    .where("result", "=", "pending")
    .execute())
    await queue.add("save", row.id, { removeOnComplete: true });
}
await recover();
setInterval(() => recover().catch(console.error), 30000);
const api = implement(contract);
const handler = new RPCHandler(
  api.router({
    list: api.list.handler(async () => {
      const rows = await db
        .selectFrom("items")
        .select("body")
        .orderBy(sql`rowid`, "desc")
        .execute();
      const items: Item[] = rows.map((r) => JSON.parse(r.body));
      return {
        items,
        current:
          items.find(
            (x) =>
              x.kind === "Project" &&
              x.data.Locations?.split("\n").includes(process.cwd()),
          )?.id ?? null,
      };
    }),
    save: api.save.handler(async ({ input: { key, item } }) => {
      const body = JSON.stringify(item);
      await db
        .insertInto("inbox")
        .values({ id: key, body, result: "pending" })
        .onConflict((c) => c.doNothing())
        .execute();
      if ((await lookup(key)).body !== body) return "conflict";
      await queue.add("save", key, { removeOnComplete: true });
      for (let i = 0; i < 100; i++) {
        await Bun.sleep(30);
        const { result } = await lookup(key);
        if (result !== "pending") return result;
      }
      return "pending";
    }),
  }),
);
const secret = crypto.randomUUID();
const host = "127.0.0.1:" + (process.env.PORT || 4310);
const origin = "http://" + host;
const browserDir = Bun.embeddedFiles.length
  ? join(import.meta.dir, "browser")
  : join(import.meta.dir, "dist/browser");
async function serve(req: Request) {
  const path = new URL(req.url).pathname;
  if (
    req.headers.get("host") !== host ||
    ![null, origin].includes(req.headers.get("origin")) ||
    ![null, "none", "same-origin"].includes(req.headers.get("sec-fetch-site"))
  )
    return new Response(null, { status: 403 });
  if (
    path === "/session" &&
    req.method === "POST" &&
    (await req.text()) === secret
  )
    return new Response(null, {
      headers: {
        "Set-Cookie":
          "literalo=" + secret + "; HttpOnly; SameSite=Strict; Path=/",
      },
    });
  if (path.startsWith("/rpc") || path === "/events") {
    if (
      !req.headers
        .get("cookie")
        ?.split("; ")
        .includes("literalo=" + secret)
    )
      return new Response(null, { status: 401 });
    if (path === "/events") {
      let close: () => void;
      return new Response(
        new ReadableStream({
          start(controller) {
            const push = () => controller.enqueue("data: refresh\n\n");
            const timer = setInterval(
              () => controller.enqueue(": ping\n\n"),
              15000,
            );
            events.addEventListener("change", push);
            close = () => {
              clearInterval(timer);
              events.removeEventListener("change", push);
            };
            push();
          },
          cancel() {
            close();
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }
    if (req.method !== "POST" || req.headers.get("origin") !== origin)
      return new Response(null, { status: 403 });
    return (
      (await handler.handle(req, { prefix: "/rpc" })).response ??
      new Response(null, { status: 404 })
    );
  }
  const name = path === "/" ? "index.html" : path.slice(1);
  if (/^[\w.-]+\.(js|css|html|txt|md)$/.test(name)) {
    const file = Bun.file(join(browserDir, name));
    if (await file.exists())
      return new Response(file, { status: name === "410.html" ? 410 : 200 });
  }
  return new Response(null, { status: 404 });
}
Bun.serve({
  hostname: "127.0.0.1",
  port: Number(host.split(":")[1]),
  idleTimeout: 60,
  maxRequestBodySize: 10 * 1024 * 1024,
  async fetch(req) {
    const res = await serve(req);
    for (const [k, v] of Object.entries({
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), unload=()",
    }))
      res.headers.set(k, v);
    return res;
  },
});
console.log(origin + "/#" + secret);
