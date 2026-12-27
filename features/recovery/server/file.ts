import { Database } from "bun:sqlite";
import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";

/** What to keep from one database. All SQL is constant code, never input. */
export type Source = {
  file: string;
  /** Copies everything. Otherwise only the listed tables and rows. */
  full: boolean;
  /** Tables to copy with their structure, with an optional WHERE clause. */
  tables?: Record<string, string>;
  /** Named queries for rows that are merged on recovery. */
  rows?: Record<string, string>;
  /** Counts changes that did not reach the external database. */
  pending?: string;
};
export type Plan = { directory: string; admin: string; sources: Source[] };
export type Row = Record<string, string | number | null | Uint8Array>;

const pattern = /^literalo-\d{8}\.\d{5}\.recover\.db$/;
export const recoveryFiles = (directory: string) =>
  readdirSync(directory).filter((name) => pattern.test(name));
export const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';
// Bearer secrets and counters are worthless after a restart.
const structureOnly = ["session", "verification", "rateLimit"];

function open(path: string) {
  const db = new Database(path, { readwrite: true, create: false });
  db.exec("PRAGMA busy_timeout=5000");
  return db;
}
function pending({ directory, sources }: Plan) {
  return sources.reduce((sum, source) => {
    const path = join(directory, source.file);
    if (!source.pending || !existsSync(path)) return sum;
    const db = open(path);
    try {
      return sum + db.query<{ n: number }, []>(source.pending).get()!.n;
    } catch {
      return sum + 1;
    } finally {
      db.close();
    }
  }, 0);
}
export const needsFile = (plan: Plan) =>
  plan.sources.some((source) => source.full) || pending(plan) > 0;

function copy(directory: string, partial: string, source: Source) {
  const db = open(join(directory, source.file));
  try {
    db.query("ATTACH DATABASE ? AS recovery").run(partial);
    // One read transaction, so the copy is a consistent moment.
    db.transaction(() => {
      db.exec(
        "CREATE TABLE IF NOT EXISTS recovery._schema(file TEXT,type TEXT,name TEXT,tbl TEXT,sql TEXT)",
      );
      const entries = db
        .query<
          { type: string; name: string; tbl_name: string; sql: string },
          []
        >(
          "SELECT type,name,tbl_name,sql FROM main.sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'",
        )
        .all();
      const save = db.query("INSERT INTO recovery._schema VALUES(?,?,?,?,?)");
      for (const { type, name, tbl_name, sql } of entries) {
        const where = source.full ? "" : source.tables?.[tbl_name];
        if (where === undefined || (!source.full && type === "trigger"))
          continue;
        save.run(source.file, type, name, tbl_name, sql);
        if (type === "table")
          db.exec(
            `CREATE TABLE recovery.${quoted(source.file + ":" + name)} AS SELECT * FROM main.${quoted(name)}
             ${structureOnly.includes(name) ? "WHERE 0" : where} ORDER BY rowid`,
          );
      }
      for (const [name, query] of Object.entries(source.rows ?? {}))
        db.exec(
          `CREATE TABLE recovery.${quoted(source.file + ":" + name)} AS ${query}`,
        );
    })();
    db.exec("DETACH DATABASE recovery");
  } finally {
    db.close();
  }
}
/** Windows syncs only what is open for writing, and no folders. */
function sync(path: string, flags: "r+" | "r") {
  const handle = openSync(path, flags);
  fsyncSync(handle);
  closeSync(handle);
}

/** Writes the file under a temporary name, so a visible file is complete. */
export function writeRecovery(plan: Plan) {
  const { directory } = plan;
  for (const name of readdirSync(directory))
    if (
      name.startsWith("literalo-") &&
      name.includes(".recover.db.partial") &&
      Date.now() - statSync(join(directory, name)).mtimeMs > 3_600_000
    )
      rmSync(join(directory, name));
  let name: string;
  let handle: number;
  for (;;) {
    const now = new Date();
    const part = (value: number, size = 2) => String(value).padStart(size, "0");
    name = `literalo-${now.getFullYear()}${part(now.getMonth() + 1)}${part(now.getDate())}.${part(now.getSeconds())}${part(now.getMilliseconds(), 3)}.recover.db`;
    try {
      if (existsSync(join(directory, name))) continue;
      handle = openSync(join(directory, name + ".partial"), "wx", 0o600);
      break;
    } catch (error) {
      if ((error as { code?: string }).code !== "EEXIST") throw error;
    }
  }
  closeSync(handle);
  const path = join(directory, name);
  const partial = path + ".partial";
  try {
    const skipped: string[] = [];
    for (const source of plan.sources) {
      if (!existsSync(join(directory, source.file))) continue;
      try {
        copy(directory, partial, source);
      } catch (error) {
        // A damaged database must not cost the healthy ones.
        console.error("Could not copy", source.file, (error as Error).message);
        skipped.push(source.file);
      }
    }
    if (skipped.length === plan.sources.length) throw Error("Nothing to copy");
    const db = open(partial);
    db.exec(
      "CREATE TABLE _meta(version INTEGER,created TEXT,admin TEXT,full INTEGER)",
    );
    db.query("INSERT INTO _meta VALUES(1,?,?,?)").run(
      new Date().toISOString(),
      plan.admin,
      Number(plan.sources.every((source) => source.full)),
    );
    db.close();
    sync(partial, "r+");
    renameSync(partial, path);
    if (process.platform !== "win32") sync(directory, "r");
    if (!skipped.length) replaceEarlier(directory, name);
    return name;
  } catch (error) {
    rmSync(partial, { force: true });
    rmSync(partial + "-journal", { force: true });
    throw error;
  }
}
/**
 * A newer file from the same databases contains the earlier one, so repeated
 * crashes keep one file. Files from other databases are not listed and stay.
 */
function replaceEarlier(directory: string, name: string) {
  const db = open(join(directory, "workspaces.sqlite"));
  try {
    db.exec("CREATE TABLE IF NOT EXISTS recovery_files(name TEXT PRIMARY KEY)");
    for (const old of db
      .query<{ name: string }, []>("SELECT name FROM recovery_files")
      .all())
      if (pattern.test(old.name))
        rmSync(join(directory, old.name), { force: true });
    db.exec("DELETE FROM recovery_files");
    db.query("INSERT INTO recovery_files VALUES(?)").run(name);
  } finally {
    db.close();
  }
}
