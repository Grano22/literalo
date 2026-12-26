import { SQL, type TransactionSQL } from "bun";
import type { Database } from "bun:sqlite";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { basename } from "node:path";
import { z } from "zod";
import { breaker, Unavailable } from "../../../packages/shared/resilience";

export type AccountTarget = {
  database: string;
  namespace: string;
  accountsKey?: string;
};
type Value = string | number | null;
type Row = Record<string, Value>;
// Table and column names are constants in the calling slice, never input.
export type Collection = {
  table: string;
  key: string;
  columns: string[];
  watch: string[];
  /** SQL condition on the row alias x. Other rows are not published yet. */
  ready?: string;
};
type Hooks = {
  before?: () => void;
  row?: (table: string, row: Row | null) => void;
  after?: () => void;
};
export type Replicate = (
  db: Database,
  collections: Collection[],
  hooks?: Hooks,
) => void;
export type ReadRows = (file: string, table: string) => Iterable<unknown>;
type Remote = { collection: string; id: string; seq: string; body: string };
type PendingRow = Row & {
  collection: string;
  entry: string;
  changed: number;
  present: number;
};

const record = z.object({
  changed: z.number(),
  row: z
    .record(z.string(), z.union([z.string(), z.number(), z.null()]))
    .nullable(),
});
const claim = z.object({ userId: z.string().min(1), email: z.email() });
export type Claim = z.output<typeof claim>;
export class WrongKey extends Error {}

export function accountSync(
  target: AccountTarget & { accountsKey: string },
  confirm: () => Promise<boolean>,
) {
  const { namespace } = target;
  const key = Buffer.from(target.accountsKey, "base64url");
  const connect = () =>
    new SQL(target.database, {
      max: 2,
      connectionTimeout: 5,
      idleTimeout: 15,
    });
  let sql = connect();
  const guarded = breaker({
    // A hanging connection never recovers, so it is replaced.
    onTimeout() {
      void sql.close({ timeout: 0 }).catch(() => {});
      sql = connect();
    },
  });
  const scope = createHash("sha256")
    .update(JSON.stringify([target.database, namespace]))
    .digest("hex");
  // The position is authenticated, so an older version cannot be replayed.
  const context = (at: Omit<Remote, "body">) =>
    Buffer.from(JSON.stringify([namespace, at.collection, at.id, at.seq]));
  function seal(at: Omit<Remote, "body">, value: object) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(context(at));
    const text = Buffer.concat([
      cipher.update(JSON.stringify(value), "utf8"),
      cipher.final(),
    ]);
    return Buffer.concat([nonce, cipher.getAuthTag(), text]).toString("base64");
  }
  function open(row: Remote): unknown {
    try {
      const bytes = Buffer.from(row.body, "base64");
      const cipher = createDecipheriv(
        "aes-256-gcm",
        key,
        bytes.subarray(0, 12),
        { authTagLength: 16 },
      );
      cipher.setAAD(context(row));
      cipher.setAuthTag(bytes.subarray(12, 28));
      return JSON.parse(
        Buffer.concat([
          cipher.update(bytes.subarray(28)),
          cipher.final(),
        ]).toString("utf8"),
      );
    } catch {
      throw new WrongKey("Account sync key does not match the external data");
    }
  }

  let ready = false;
  async function init() {
    if (ready) return;
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext('literalo_accounts'))`;
      await tx`CREATE SEQUENCE IF NOT EXISTS literalo_accounts_seq`;
      await tx`CREATE TABLE IF NOT EXISTS literalo_accounts(
        namespace TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL,
        seq BIGINT NOT NULL, body TEXT NOT NULL,
        PRIMARY KEY(namespace,collection,id))`;
      await tx`CREATE INDEX IF NOT EXISTS literalo_accounts_stream ON literalo_accounts(namespace,seq)`;
    });
    ready = true;
  }
  // One writer per namespace, so a reader never skips an uncommitted position.
  const locked = <T>(work: (tx: TransactionSQL) => Promise<T>) =>
    sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtext(${"accounts:" + namespace}))`;
      return work(tx);
    });
  async function read(tx: SQL, collection: string, id: string) {
    const [row]: Remote[] =
      await tx`SELECT collection,id,seq::text,body FROM literalo_accounts
        WHERE namespace=${namespace} AND collection=${collection} AND id=${id}`;
    return row;
  }
  async function write(
    tx: TransactionSQL,
    collection: string,
    id: string,
    value: object,
  ) {
    const [{ seq }]: { seq: string }[] =
      await tx`SELECT nextval('literalo_accounts_seq')::text AS seq`;
    const body = seal({ collection, id, seq }, value);
    await tx`INSERT INTO literalo_accounts VALUES(${namespace},${collection},${id},${seq}::bigint,${body})
      ON CONFLICT(namespace,collection,id) DO UPDATE SET seq=excluded.seq,body=excluded.body`;
  }

  async function claimed() {
    await init();
    const row = await read(sql, "admin", "admin");
    return row ? claim.parse(open(row)) : undefined;
  }
  /** Registers the first administrator and returns whoever holds the claim. */
  async function claimAdmin(admin: Claim) {
    await init();
    return locked(async (tx) => {
      const row = await read(tx, "admin", "admin");
      if (row) return claim.parse(open(row));
      await write(tx, "admin", "admin", admin);
      return admin;
    });
  }

  function replica(db: Database, collections: Collection[], hooks: Hooks) {
    const names = collections.map(({ table }) => table);
    db.exec(`
      CREATE TABLE IF NOT EXISTS replica_state(id INTEGER PRIMARY KEY CHECK(id=1),applying INTEGER NOT NULL);
      INSERT OR IGNORE INTO replica_state VALUES(1,0);
      CREATE TABLE IF NOT EXISTS replica_cursor(scope TEXT PRIMARY KEY,seq TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS replica_outbox(collection TEXT NOT NULL,id TEXT NOT NULL,changed INTEGER NOT NULL,PRIMARY KEY(collection,id));
      CREATE TABLE IF NOT EXISTS replica_seen(scope TEXT NOT NULL,collection TEXT NOT NULL,id TEXT NOT NULL,changed INTEGER NOT NULL,PRIMARY KEY(scope,collection,id));
    `);
    const tables = new Map(
      collections.map((entry) => {
        const { table, key: id, columns, watch } = entry;
        const list = columns.map((name) => `"${name}"`).join(",");
        const queue = (row: string) => `
          WHEN (SELECT applying FROM replica_state)=0
          BEGIN INSERT INTO replica_outbox VALUES('${table}',${row}."${id}",CAST(unixepoch('subsec')*1000 AS INTEGER))
            ON CONFLICT(collection,id) DO UPDATE SET changed=max(excluded.changed,changed+1); END`;
        db.exec(
          `CREATE TRIGGER IF NOT EXISTS replica_${table}_insert AFTER INSERT ON "${table}" ${queue("NEW")}`,
        );
        db.exec(
          `CREATE TRIGGER IF NOT EXISTS replica_${table}_delete AFTER DELETE ON "${table}" ${queue("OLD")}`,
        );
        if (watch.length)
          db.exec(
            `CREATE TRIGGER IF NOT EXISTS replica_${table}_update AFTER UPDATE OF ${watch.map((name) => `"${name}"`).join(",")} ON "${table}" ${queue("NEW")}`,
          );
        return [
          table,
          {
            ...entry,
            pending: `SELECT o.collection,o.id AS entry,o.changed,x."${id}" IS NOT NULL AS present,${columns.map((name) => `x."${name}"`).join(",")}
              FROM replica_outbox o LEFT JOIN "${table}" x ON x."${id}"=o.id
              WHERE o.collection='${table}' AND (x."${id}" IS NULL OR ${entry.ready ?? "1"}) ORDER BY o.rowid`,
            get: db.query<Row, [string]>(
              `SELECT ${list} FROM "${table}" WHERE "${id}"=?`,
            ),
            put: db.query(
              `INSERT INTO "${table}"(${list}) VALUES(${columns.map(() => "?").join(",")})
               ON CONFLICT("${id}") DO UPDATE SET ${columns.map((name) => `"${name}"=excluded."${name}"`).join(",")}`,
            ),
            remove: db.query(`DELETE FROM "${table}" WHERE "${id}"=?`),
          },
        ] as const;
      }),
    );
    db.transaction(() => {
      if (db.query("SELECT 1 FROM replica_cursor WHERE scope=?").get(scope))
        return;
      // Existing rows start as the oldest version, so external changes win.
      for (const { table, key: id } of collections)
        db.exec(
          `INSERT OR IGNORE INTO replica_outbox SELECT '${table}',"${id}",1 FROM "${table}"`,
        );
      db.query("INSERT INTO replica_cursor VALUES(?,'0')").run(scope);
    }).immediate();

    const queued = db.query<{ changed: number }, [string, string]>(
      "SELECT changed FROM replica_outbox WHERE collection=? AND id=?",
    );
    const settle = db.query(
      "DELETE FROM replica_outbox WHERE collection=? AND id=? AND changed<=?",
    );
    const seen = db.query<{ changed: number }, [string, string, string]>(
      "SELECT changed FROM replica_seen WHERE scope=? AND collection=? AND id=?",
    );
    const see = db.query(
      "INSERT INTO replica_seen VALUES(?,?,?,?) ON CONFLICT(scope,collection,id) DO UPDATE SET changed=excluded.changed",
    );
    const cursor = db.query<{ seq: string }, [string]>(
      "SELECT seq FROM replica_cursor WHERE scope=?",
    );
    // Parents precede the rows that reference them.
    const waiting = [...tables.values()].map(({ pending, columns }) => ({
      columns,
      all: db.query<PendingRow, []>(pending),
      count: db.query<{ n: number }, []>(
        `SELECT count(*) AS n FROM (${pending})`,
      ),
    }));
    const only = (columns: string[], row: Row): Row =>
      Object.fromEntries(columns.map((name) => [name, row[name] ?? null]));
    const pending = () =>
      waiting.flatMap(({ all, columns }) =>
        all.all().map((row) => ({
          collection: row.collection,
          id: row.entry,
          changed: row.changed,
          row: row.present ? only(columns, row) : null,
        })),
      );
    async function publish() {
      const entries = pending();
      if (!entries.length) return;
      const versions = await locked(async (tx) => {
        const sent: number[] = [];
        for (const { collection, id, changed, row } of entries) {
          const old = await read(tx, collection, id);
          const remote = old && record.parse(open(old));
          const known = seen.get(scope, collection, id)?.changed;
          // An edit of the version we last saw always follows it.
          const follows = !!remote && known === remote.changed;
          if (
            remote &&
            (remote.row === null || (!follows && remote.changed > changed))
          ) {
            sent.push(0);
            continue;
          }
          const version = follows
            ? Math.max(changed, remote.changed + 1)
            : changed;
          await write(tx, collection, id, { changed: version, row });
          sent.push(version);
        }
        return sent;
      });
      db.transaction(() => {
        entries.forEach(({ collection, id, changed }, i) => {
          settle.run(collection, id, changed);
          if (versions[i]) see.run(scope, collection, id, versions[i]);
        });
      }).immediate();
    }
    const store = db.transaction(
      (table: string, id: string, row: Row | null) => {
        const entry = tables.get(table)!;
        hooks.row?.(table, row);
        if (row)
          entry.put.run(...entry.columns.map((name) => row[name] ?? null));
        else entry.remove.run(id);
      },
    );
    const apply = db.transaction((rows: Remote[]) => {
      let skipped = 0;
      let last = BigInt(cursor.get(scope)!.seq);
      db.exec("UPDATE replica_state SET applying=1");
      hooks.before?.();
      for (const remote of rows) {
        const { changed, row } = record.parse(open(remote));
        const local = queued.get(remote.collection, remote.id);
        if (BigInt(remote.seq) > last) last = BigInt(remote.seq);
        // A newer local edit is published on the next cycle.
        if (row && local && local.changed >= changed) continue;
        try {
          store(remote.collection, remote.id, row);
          see.run(scope, remote.collection, remote.id, changed);
          settle.run(
            remote.collection,
            remote.id,
            row ? changed : Number.MAX_SAFE_INTEGER,
          );
        } catch (error) {
          // For example, the same email registered separately on both sides.
          if (!String((error as { code?: string }).code).includes("CONSTRAINT"))
            throw error;
          skipped++;
        }
      }
      hooks.after?.();
      db.exec("UPDATE replica_state SET applying=0");
      db.query("UPDATE replica_cursor SET seq=? WHERE scope=?").run(
        String(last),
        scope,
      );
      return skipped;
    });
    async function pull() {
      const rows: Remote[] =
        await sql`SELECT collection,id,seq::text,body FROM literalo_accounts
          WHERE namespace=${namespace} AND collection IN ${sql(names)} AND seq>${cursor.get(scope)!.seq}::bigint`;
      // Parents precede the rows that reference them.
      rows.sort(
        (a, b) => names.indexOf(a.collection) - names.indexOf(b.collection),
      );
      return rows.length ? apply.immediate(rows) : 0;
    }
    const requeue = db.query(
      "INSERT INTO replica_outbox VALUES(?,?,?) ON CONFLICT(collection,id) DO UPDATE SET changed=excluded.changed",
    );
    const file = basename(db.filename);
    /** Merges recovered changes that are newer than what is known here. */
    const restore = db.transaction((read: ReadRows) => {
      let merged = 0;
      db.exec("UPDATE replica_state SET applying=1");
      hooks.before?.();
      for (const [name, { columns }] of tables)
        for (const row of read(
          file,
          "replica:" + name,
        ) as Iterable<PendingRow>) {
          const { entry: id, changed } = row;
          const local = Math.max(
            queued.get(name, id)?.changed ?? 0,
            seen.get(scope, name, id)?.changed ?? 0,
          );
          if (changed <= local) continue;
          try {
            store(name, id, row.present ? only(columns, row) : null);
            requeue.run(name, id, changed);
            merged++;
          } catch (error) {
            if (
              !String((error as { code?: string }).code).includes("CONSTRAINT")
            )
              throw error;
            console.warn("Skipped a recovered account that exists separately");
          }
        }
      hooks.after?.();
      db.exec("UPDATE replica_state SET applying=0");
      return merged;
    });
    return {
      publish,
      pull,
      restore: (read: ReadRows) => restore.immediate(read),
      waiting: () => waiting.reduce((n, { count }) => n + count.get()!.n, 0),
      snapshot: {
        file,
        full: false,
        rows: Object.fromEntries(
          [...tables].map(([name, table]) => [
            "replica:" + name,
            table.pending,
          ]),
        ),
        pending: `SELECT ${[...tables.values()].map((table) => `(SELECT count(*) FROM (${table.pending}))`).join("+")} AS n`,
      },
    };
  }

  const replicas: ReturnType<typeof replica>[] = [];
  let confirmed = false;
  let running: Promise<void> | undefined;
  let conflicts = 0;
  let syncedAt: string | null = null;
  let problem: "admin" | "key" | "offline" | null = null;
  async function exchange() {
    await init();
    confirmed ||= await confirm();
    if (confirmed) {
      for (const entry of replicas) {
        await entry.publish();
        conflicts += await entry.pull();
      }
      syncedAt = new Date().toISOString();
    }
    if (confirmed || problem !== "admin") problem = null;
  }
  const cycle = () =>
    (running ??= guarded(exchange)
      .catch((error) => {
        // An open circuit only repeats the problem that opened it.
        if (error instanceof Unavailable && problem) return;
        const next = error instanceof WrongKey ? "key" : "offline";
        if (problem !== next)
          console.warn("Account sync will retry", (error as Error).name, next);
        problem = next;
      })
      .finally(() => (running = undefined)));
  const waiting = () =>
    replicas.reduce((sum, entry) => sum + entry.waiting(), 0);
  return {
    claimed,
    claimAdmin,
    replicate: ((db, collections, hooks = {}) => {
      replicas.push(replica(db, collections, hooks));
    }) satisfies Replicate,
    /** Fetches external accounts before the server accepts requests. */
    async bootstrap() {
      for (const entry of replicas) conflicts += await entry.pull();
    },
    /** True once this installation is known to share the administrator. */
    joined: () => confirmed,
    refuse() {
      if (problem !== "admin")
        console.warn(
          "Account sync is off. The external database has a different administrator.",
        );
      problem = "admin";
    },
    start() {
      setInterval(() => void cycle(), 2000).unref();
      void cycle();
    },
    cycle,
    waiting,
    refused: () => problem === "admin",
    restore: (read: ReadRows) =>
      replicas.reduce((sum, entry) => sum + entry.restore(read), 0),
    snapshot: () => replicas.map((entry) => entry.snapshot),
    status: () => ({
      problem,
      conflicts,
      syncedAt,
      pending: waiting(),
    }),
  };
}
