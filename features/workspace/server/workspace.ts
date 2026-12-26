import type { SyncSettings } from "./sync-settings";
import { workspaceSync, type Pending } from "./sync";
import { Busy } from "../../../packages/shared/resilience";
import { Database } from "bun:sqlite";
import { Kysely, sql } from "kysely";
import { BunSqliteDialect } from "kysely-bun-sqlite";
import { Queue, Worker } from "bunqueue/client";
import { implement, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { contract, type Author, type Item } from "../../../packages/shared";
import { join } from "node:path";
import { existsSync } from "node:fs";

export async function workspace(
  directory: string,
  adminId: string,
  isVerifiedUser: (id: string) => boolean,
  settings: SyncSettings,
  formerAdmins: string[],
  sharesAccounts: () => boolean,
) {
  // A separate file prevents old single-user executables from reading member data.
  const database = new Database(join(directory, "workspaces.sqlite"));
  database.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000");
  const legacy = join(directory, "workspace.sqlite");
  const importLegacy =
    existsSync(legacy) &&
    !database
      .query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='items'")
      .get();
  if (importLegacy) database.query("ATTACH DATABASE ? AS legacy").run(legacy);
  database
    .transaction(() => {
      if (
        database
          .query(
            "SELECT 1 FROM main.sqlite_master WHERE type='table' AND name='items'",
          )
          .get()
      )
        return;
      database.exec(`
   CREATE TABLE items(owner TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(owner,id));
   CREATE TABLE inbox(id TEXT PRIMARY KEY,owner TEXT NOT NULL,body TEXT NOT NULL,result TEXT NOT NULL);
   CREATE INDEX pending_inbox ON inbox(result) WHERE result='pending';
  `);
      if (importLegacy) {
        database
          .query(
            "INSERT INTO main.items(owner,id,body) SELECT ?,id,body FROM legacy.items ORDER BY rowid",
          )
          .run(adminId);
        if (
          database
            .query(
              "SELECT 1 FROM legacy.sqlite_master WHERE type='table' AND name='inbox'",
            )
            .get()
        ) {
          database
            .query(
              "INSERT INTO main.inbox(owner,id,body,result) SELECT ?,?||':'||id,body,result FROM legacy.inbox",
            )
            .run(adminId, adminId);
        }
      }
    })
    .immediate();
  if (importLegacy) database.exec("DETACH DATABASE legacy");
  database
    .transaction(() => {
      for (const table of [
        "items",
        "inbox",
        "sync_outbox",
        "sync_installation",
      ])
        if (
          database
            .query(
              `SELECT 1 FROM pragma_table_info('${table}') WHERE name='owner'`,
            )
            .get()
        )
          for (const former of formerAdmins)
            database
              .query(`UPDATE OR IGNORE ${table} SET owner=? WHERE owner=?`)
              .run(adminId, former);
    })
    .immediate();
  type Result = "saved" | "conflict" | "pending";
  type Row = { id: string; body: string; owner: string };
  const db = new Kysely<{ items: Row; inbox: Row & { result: Result } }>({
    dialect: new BunSqliteDialect({ database }),
  });
  const events = new EventTarget();
  const sync = workspaceSync(
    database,
    adminId,
    (owner) => events.dispatchEvent(new Event(owner)),
    settings.active,
    sharesAccounts,
  );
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
      if (msg.result !== "pending") return;
      const owner = msg.owner;
      const x: Item = JSON.parse(msg.body);
      async function get(key: string | null): Promise<Item | undefined> {
        if (!key) return;
        const row = await tx
          .selectFrom("items")
          .select("body")
          .where("owner", "=", owner)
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
        const body = JSON.stringify({
          ...x,
          // Records from before authors were kept stay without a creator.
          createdBy: old ? old.createdBy : x.changedBy,
          revision: x.revision + 1,
        });
        await tx
          .insertInto("items")
          .values({ id: x.id, body, owner })
          .onConflict((c) => c.columns(["owner", "id"]).doUpdateSet({ body }))
          .execute();
      }
      await tx
        .updateTable("inbox")
        .set({ result: valid ? "saved" : "conflict" })
        .where("id", "=", id)
        .execute();
      return valid ? owner : null;
    });
    if (changed) events.dispatchEvent(new Event(changed));
  }
  async function recover() {
    for (const row of await db
      .selectFrom("inbox")
      .select("id")
      .where("result", "=", "pending")
      .execute())
      await queue.add("save", row.id, { removeOnComplete: true });
  }
  // Old keys only serve retries, which the revision check also stops.
  const forget = database.query(
    "DELETE FROM inbox WHERE result<>'pending' AND rowid<(SELECT max(rowid)-1000 FROM inbox)",
  );
  async function start() {
    new Worker<string>("inbox", async (job) => processMessage(job.data), {
      embedded: true,
      concurrency: 1,
    });
    sync?.start();
    await recover();
    setInterval(async () => {
      try {
        forget.run();
        await recover();
      } catch (error) {
        console.error(error);
      }
    }, 30000).unref();
  }
  const pendingSaves = database.query<{ n: number }, []>(
    "SELECT count(*) AS n FROM inbox WHERE result='pending'",
  );
  type Rows = (file: string, table: string) => Iterable<unknown>;
  /** Merges recovered records. Must run before start. */
  const restore = database.transaction((read: Rows) => {
    const file = "workspaces.sqlite";
    let merged = 0;
    const put = database.query(
      `INSERT INTO items(owner,id,body) VALUES(?,?,?) ON CONFLICT(owner,id) DO UPDATE SET body=excluded.body
       WHERE json_extract(excluded.body,'$.revision')>json_extract(items.body,'$.revision')`,
    );
    for (const row of read(file, "items") as Iterable<Row>)
      merged += put.run(row.owner, row.id, row.body).changes ? 1 : 0;
    const changes = read(file, "sync_outbox") as Iterable<Pending>;
    if (sync) merged += sync.restore(changes);
    else
      for (const row of changes)
        merged += put.run(row.owner, row.id, row.body).changes ? 1 : 0;
    const accept = database.query(
      "INSERT OR IGNORE INTO inbox(id,owner,body,result) VALUES(?,?,?,'pending')",
    );
    for (const row of read(file, "inbox") as Iterable<Row & { result: Result }>)
      if (row.result === "pending")
        merged += accept.run(row.id, row.owner, row.body).changes;
    return merged;
  });
  async function list(owner: string) {
    const rows = await db
      .selectFrom("items")
      .select("body")
      .where("owner", "=", owner)
      .orderBy(sql`rowid`, "desc")
      .execute();
    return rows.map((r): Item => {
      const record = JSON.parse(r.body);
      return sync ? sync.listed(owner, record) : record;
    });
  }
  async function save(
    owner: string,
    requestKey: string,
    item: Item,
    by: Author,
  ): Promise<Result> {
    if (
      item.kind === "Project" &&
      item.data.Owner !== undefined &&
      !isVerifiedUser(item.data.Owner)
    )
      return "conflict";
    const key = owner + ":" + requestKey;
    const { storage, createdBy, changedBy, ...record } = item;
    const body = JSON.stringify({ ...record, changedBy: by });
    // Refuse before accepting, so every accepted save is also finished.
    if (pendingSaves.get()!.n >= 200) throw new Busy(2);
    await db
      .insertInto("inbox")
      .values({ id: key, body, owner, result: "pending" })
      .onConflict((c) => c.doNothing())
      .execute();
    const message = await lookup(key);
    if (message.owner !== owner || message.body !== body) return "conflict";
    await queue.add("save", key, { removeOnComplete: true });
    for (let i = 0; i < 100; i++) {
      await Bun.sleep(30);
      const { result } = await lookup(key);
      if (result !== "pending") return result;
    }
    return "pending";
  }
  const api = implement(contract).$context<{ owner: string; by: Author }>();
  const handler = new RPCHandler(
    api.router({
      list: api.list.handler(async ({ context: { owner } }) => {
        const items = await list(owner);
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
      save: api.save.handler(({ input, context }) =>
        save(context.owner, input.key, input.item, context.by).catch(
          (error) => {
            throw error instanceof Busy
              ? new ORPCError("SERVICE_UNAVAILABLE", { status: 503 })
              : error;
          },
        ),
      ),
    }),
  );
  return {
    handler,
    events,
    list,
    save,
    start,
    restore: (read: Rows) => restore.immediate(read),
    flush: () => sync?.cycle(),
    unsynced: () => sync?.unsynced() ?? 0,
    /** What a recovery file must hold. `members` sync only with accounts. */
    snapshot(members: boolean) {
      const own = "owner=(SELECT owner FROM sync_installation)";
      return settings.active.global
        ? {
            file: "workspaces.sqlite",
            full: false,
            tables: {
              items: members ? "WHERE 0" : `WHERE NOT ${own}`,
              inbox: "WHERE result='pending'",
              sync_outbox: "",
              sync_settings: "",
            },
            pending: `SELECT (SELECT count(*) FROM sync_outbox${members ? "" : " WHERE " + own})+(SELECT count(*) FROM inbox WHERE result='pending') AS n`,
          }
        : { file: "workspaces.sqlite", full: true };
    },
    async syncSettings(request: Request, owner: string) {
      if (owner !== adminId) return new Response(null, { status: 403 });
      const projects = (await list(owner))
        .filter((row) => row.kind === "Project")
        .map(({ id, title }) => ({ id, title }));
      return settings.handle(request, projects);
    },
    async attachment(owner: string, id: string, hash: string) {
      if (!sync) return new Response(null, { status: 404 });
      try {
        const bytes = await sync.download(owner, id, hash);
        return bytes
          ? new Response(Buffer.from(bytes), {
              headers: {
                "Content-Type": "application/octet-stream",
                "Content-Disposition": "attachment",
              },
            })
          : new Response(null, { status: 404 });
      } catch {
        return new Response(null, { status: 503 });
      }
    },
  };
}
