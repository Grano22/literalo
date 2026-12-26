import type { SyncSettings } from "./sync-settings";
import { filesOf, largeFiles } from "./large-files";
import { workspaceSync, type Pending } from "./sync";
import { Busy } from "../../../packages/shared/resilience";
import { Database } from "bun:sqlite";
import { Kysely, sql, type Transaction } from "kysely";
import { BunSqliteDialect } from "kysely-bun-sqlite";
import { Queue, Worker } from "bunqueue/client";
import { implement, ORPCError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import {
  contract,
  isModel,
  isPhoto,
  mostBytes,
  maxAssetSize,
  type Author,
  type FeaturePatch,
  type HistoryPoint,
  type Item,
  type ReactionChange,
} from "../../../packages/shared";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";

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
  type Removal = { remove: string; name: string };
  type Patch = { id: string; patch: FeaturePatch };
  type React = { id: string; react: ReactionChange };
  type Tables = { items: Row; inbox: Row & { result: Result } };
  const db = new Kysely<Tables>({
    dialect: new BunSqliteDialect({ database }),
  });
  const events = new EventTarget();
  const files = largeFiles(database);
  const sync = workspaceSync(
    database,
    adminId,
    (owner) => events.dispatchEvent(new Event(owner)),
    settings.active,
    sharesAccounts,
    files,
  );
  const queue = new Queue<string>("inbox", { embedded: true });
  const lookup = (id: string) =>
    db
      .selectFrom("inbox")
      .selectAll()
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
  /** Keeps where a record was and who made it, but none of its content. */
  async function removeRecord(
    tx: Transaction<Tables>,
    owner: string,
    { remove, name, changedBy }: Removal & { changedBy: Author },
  ): Promise<string[] | false> {
    const rows = (
      await tx
        .selectFrom("items")
        .select("body")
        .where("owner", "=", owner)
        .execute()
    ).map((row): Item => JSON.parse(row.body));
    const record = rows.find((row) => row.id === remove);
    if (
      (record?.kind !== "Project" && record?.kind !== "Asset") ||
      record.deleted ||
      record.title.trim() !== name.trim()
    )
      return false;
    const inside = new Set([remove]);
    const released: string[] = [];
    // Twice, because comments are inside discussions and tickets.
    for (let depth = 0; depth < 2; depth++)
      for (const row of rows)
        if (row.parent && inside.has(row.parent)) inside.add(row.id);
    for (const row of rows) {
      if (!inside.has(row.id) || row.deleted) continue;
      const { id, kind, parent, revision, createdBy } = row;
      if (row.file?.blob) released.push(row.file.blob);
      const body: Item = {
        id,
        kind,
        parent,
        title: "Deleted",
        data: kind === "Ticket" ? { Status: "Archived" } : {},
        revision: revision + 1,
        createdBy,
        changedBy,
        deleted: true,
      };
      await tx
        .updateTable("items")
        .set({ body: JSON.stringify(body) })
        .where("owner", "=", owner)
        .where("id", "=", id)
        .execute();
      // Finished requests still hold what was saved.
      await tx
        .deleteFrom("inbox")
        .where("owner", "=", owner)
        .where("result", "!=", "pending")
        .where(sql`json_extract(body,'$.id')`, "=", id)
        .execute();
    }
    return released;
  }
  /** Returns the feature in its new state, or nothing when nothing is new. */
  function patched(
    old: Item | undefined,
    { patch, changedBy }: Patch & { changedBy: Author },
  ): Item | undefined {
    if (old?.kind !== "Feature" || old.deleted) return;
    const data = { ...old.data };
    const changes: HistoryPoint["changes"] = [];
    for (const [field, to] of Object.entries(patch.data)) {
      const from = old.data[field] ?? "";
      if (to === from) continue;
      if (to) data[field] = to;
      else delete data[field];
      // The point shows its commit on its own.
      if (field !== "Last change") changes.push({ field, from, to });
    }
    const commit = patch.data["Last change"] || undefined;
    if (
      !changes.length &&
      !patch.note &&
      data["Last change"] === old.data["Last change"]
    )
      return;
    const point = {
      ...newPoint(changedBy),
      commit,
      note: patch.note || undefined,
      changes,
    };
    return {
      ...old,
      data,
      changedBy,
      revision: old.revision + 1,
      history: [...(old.history ?? []), point],
    };
  }
  /** Returns the board with a reaction more or less, as it is when it fits. */
  function reacted(
    old: Item | undefined,
    { react, changedBy }: React & { changedBy: Author },
  ): Item | undefined {
    if (old?.kind !== "Asset" || old.deleted) return;
    const { objects, emoji, on } = react;
    const meant = new Set(objects);
    const known = old.reactions ?? [];
    const others = known.filter(
      (x) =>
        !meant.has(x.object) || x.emoji !== emoji || x.by.id !== changedBy.id,
    );
    const had = known.length - others.length;
    if (had === (on ? meant.size : 0)) return old;
    const added = on
      ? [...meant].map((object) => ({ object, emoji, by: changedBy }))
      : [];
    const reactions = [...others, ...added];
    if (on && reactions.length > 5000) return;
    // An opinion is no change of the board, so its last author stays.
    return { ...old, reactions, revision: old.revision + 1 };
  }
  const newPoint = (by?: Author): HistoryPoint => ({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    by,
    changes: [],
  });
  async function processMessage(id: string) {
    let released: string[] = [];
    const changed = await db.transaction().execute(async (tx) => {
      const msg = await tx
        .selectFrom("inbox")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirstOrThrow();
      if (msg.result !== "pending") return;
      const owner = msg.owner;
      const request:
        Item | ((Removal | Patch | React) & { changedBy: Author }) = JSON.parse(
        msg.body,
      );
      if ("remove" in request) {
        const removed = await removeRecord(tx, owner, request);
        if (removed) released = removed;
        await tx
          .updateTable("inbox")
          .set({ result: removed ? "saved" : "conflict" })
          .where("id", "=", id)
          .execute();
        return removed ? owner : null;
      }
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
      if ("patch" in request || "react" in request) {
        const before = await get(request.id);
        const next =
          "patch" in request
            ? patched(before, request)
            : reacted(before, request);
        if (next && next !== before)
          await tx
            .updateTable("items")
            .set({ body: JSON.stringify(next) })
            .where("owner", "=", owner)
            .where("id", "=", request.id)
            .execute();
        await tx
          .updateTable("inbox")
          .set({ result: next ? "saved" : "conflict" })
          .where("id", "=", id)
          .execute();
        return next && next !== before ? owner : null;
      }
      const x = request;
      const old = await get(x.id),
        parent = await get(x.parent),
        source = await get(x.source ?? null),
        feature = await get(x.data.Feature ?? null);
      if (x.kind === "Asset" && x.file) {
        // Lists leave the content out, so it returns only when it is new.
        const large = files.ready(owner, x.file.blob ?? "");
        delete x.file.size;
        if (x.file.content)
          x.file.blob = createHash("sha256")
            .update(Buffer.from(x.file.content, "base64"))
            .digest("hex");
        else if (x.file.blob === old?.file?.blob) x.file = old?.file;
        else if (
          large &&
          (isModel(x.file.type) || isPhoto(x.file.type)) &&
          large.size <= mostBytes(x.file.type)
        )
          x.file.size = large.size;
        else delete x.file;
      }
      const valid =
        (x.kind !== "Asset" || !!x.file) &&
        (old
          ? old.revision === x.revision &&
            !old.deleted &&
            old.parent === x.parent &&
            old.kind === x.kind &&
            old.source === x.source
          : x.revision === 0) &&
        !parent?.deleted &&
        (x.kind === "Project" ||
          (x.kind === "Comment"
            ? parent?.kind === "Discussion" || parent?.kind === "Ticket"
            : parent?.kind === "Project")) &&
        (!x.data.Feature ||
          (feature?.kind === "Feature" && feature.parent === x.parent)) &&
        (!x.source ||
          (source?.kind === "Discussion" && source.parent === x.parent));
      if (valid) {
        const body = JSON.stringify({
          ...x,
          // Records from before authors were kept stay without a creator.
          createdBy: old ? old.createdBy : x.changedBy,
          reactions: old?.reactions,
          history: old
            ? old.history
            : x.kind === "Feature"
              ? [
                  {
                    ...newPoint(x.changedBy),
                    added: true,
                    commit: x.data["Last change"],
                  },
                ]
              : undefined,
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
    if (changed) files.release(changed, released);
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
    `DELETE FROM inbox WHERE result<>'pending' AND (rowid<(SELECT max(rowid)-1000 FROM inbox)
      OR (length(body)>100000 AND rowid<(SELECT max(rowid)-20 FROM inbox)))`,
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
        files.sweep();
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
       WHERE json_extract(excluded.body,'$.revision')>json_extract(items.body,'$.revision')
         AND json_extract(items.body,'$.deleted') IS NULL`,
    );
    for (const row of read(file, "items") as Iterable<Row>)
      merged += put.run(row.owner, row.id, row.body).changes ? 1 : 0;
    const changes = read(file, "sync_outbox") as Iterable<Pending>;
    files.restore(read(file, "files"), read(file, "file_parts"));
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
      // Assets are many and large. Their content has its own address.
      .select(
        sql<string>`iif(json_extract(body,'$.kind')='Asset',json_replace(body,'$.file.content',''),body)`.as(
          "body",
        ),
      )
      .where("owner", "=", owner)
      .orderBy(sql`rowid`, "desc")
      .execute();
    const items = rows.map((r): Item => JSON.parse(r.body));
    const gone = new Set(items.filter((x) => x.deleted).map((x) => x.id));
    // Another installation may have added something to a deleted project.
    for (let depth = 0; gone.size && depth < 2; depth++)
      for (const x of items) if (x.parent && gone.has(x.parent)) gone.add(x.id);
    return items
      .filter((x) => !gone.has(x.id))
      .map((x) => (sync ? sync.listed(owner, x) : x));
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
    // Clients cannot set these. Some have requests of their own.
    const {
      storage,
      createdBy,
      changedBy,
      history,
      reactions,
      deleted,
      ...record
    } = item;
    return accept(owner, requestKey, record, by);
  }
  /** Stores a request before it is processed, so none gets lost. */
  async function accept(
    owner: string,
    requestKey: string,
    request: Omit<Item, "changedBy"> | Removal | Patch | React,
    by: Author,
  ): Promise<Result> {
    const key = owner + ":" + requestKey;
    const body = JSON.stringify({ ...request, changedBy: by });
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
  /** Reads one file of a record from here or from the external storage. */
  async function content(owner: string, id: string, hash: string) {
    const row = await db
      .selectFrom("items")
      .select("body")
      .where("owner", "=", owner)
      .where("id", "=", id)
      .executeTakeFirst();
    const { file }: Partial<Item> = row ? JSON.parse(row.body) : {};
    const own = file?.blob === hash ? file : undefined;
    if (own?.size) {
      const { size, type } = own;
      const fetch = sync?.partOf(owner, id, hash);
      const stream = () => files.stream(owner, hash, size, fetch);
      return { type, size, stream };
    }
    const bytes = own?.content
      ? Buffer.from(own.content, "base64")
      : await sync?.download(owner, id, hash);
    return bytes && { bytes, type: own?.type, size: bytes.length };
  }
  /** Deletes an asset, or a project with all in it, when the name matches. */
  const remove = (
    owner: string,
    requestKey: string,
    id: string,
    name: string,
    by: Author,
  ) => accept(owner, requestKey, { remove: id, name }, by);
  /** Gives a feature a new state and adds a point to its history. */
  const patch = (
    owner: string,
    requestKey: string,
    id: string,
    change: FeaturePatch,
    by: Author,
  ) => accept(owner, requestKey, { id, patch: change }, by);
  /** Adds the reaction of a person or an agent to a board, or takes it back. */
  const react = (
    owner: string,
    requestKey: string,
    id: string,
    change: ReactionChange,
    by: Author,
  ) => accept(owner, requestKey, { id, react: change }, by);
  const busy = (error: unknown): never => {
    throw error instanceof Busy
      ? new ORPCError("SERVICE_UNAVAILABLE", { status: 503 })
      : error;
  };
  const api = implement(contract).$context<{ owner: string; by: Author }>();
  const handler = new RPCHandler(
    api.router({
      list: api.list.handler(async ({ context: { owner, by } }) => {
        const items = await list(owner);
        return {
          items,
          me: by,
          current:
            items.find(
              (x) =>
                x.kind === "Project" &&
                x.data.Locations?.split("\n").includes(process.cwd()),
            )?.id ?? null,
        };
      }),
      save: api.save.handler(({ input, context: { owner, by } }) =>
        save(owner, input.key, input.item, by).catch(busy),
      ),
      patch: api.patch.handler(({ input, context: { owner, by } }) =>
        patch(owner, input.key, input.id, input.change, by).catch(busy),
      ),
      react: api.react.handler(({ input, context: { owner, by } }) =>
        react(owner, input.key, input.id, input.change, by).catch(busy),
      ),
      remove: api.remove.handler(({ input, context: { owner, by } }) =>
        remove(owner, input.key, input.id, input.name, by).catch(busy),
      ),
    }),
  );
  return {
    handler,
    events,
    list,
    content,
    save,
    patch,
    react,
    remove,
    start,
    restore: (read: Rows) => restore.immediate(read),
    flush: () => sync?.cycle(),
    unsynced: () => sync?.unsynced() ?? 0,
    /** What a recovery file must hold. `members` sync only with accounts. */
    snapshot(members: boolean) {
      const own = "owner=(SELECT owner FROM sync_installation)";
      const unsaved = [
        "items WHERE " + (members ? "0" : "NOT items." + own),
        "inbox WHERE result='pending'",
        "sync_outbox WHERE 1",
      ];
      return settings.active.global
        ? {
            file: "workspaces.sqlite",
            full: false,
            tables: {
              items: members ? "WHERE 0" : `WHERE NOT ${own}`,
              inbox: "WHERE result='pending'",
              sync_outbox: "",
              files: filesOf("files", unsaved),
              file_parts: filesOf("file_parts", unsaved),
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
    /** Takes a part of a large file. A record names the file afterwards. */
    async upload(request: Request, owner: string, hash: string, part: number) {
      if (request.method !== "PUT") return new Response(null, { status: 405 });
      const size = Number(new URL(request.url).searchParams.get("size"));
      const bytes = new Uint8Array(await request.arrayBuffer());
      const state = Number.isInteger(size)
        ? await files.add(owner, hash, size, part, bytes)
        : "refused";
      const status = { more: 200, ready: 200, refused: 422, full: 507 }[state];
      return Response.json({ state }, { status });
    },
    async attachment(owner: string, id: string, hash: string) {
      try {
        const found = await content(owner, id, hash);
        return found
          ? new Response(
              found.stream ? found.stream() : Buffer.from(found.bytes),
              {
                headers: {
                  // Pictures need their type. As an attachment none is opened.
                  "Content-Type": found.type?.startsWith("image/")
                    ? found.type
                    : "application/octet-stream",
                  "Content-Disposition": "attachment",
                },
              },
            )
          : new Response(null, { status: 404 });
      } catch {
        return new Response(null, { status: 503 });
      }
    },
  };
}
