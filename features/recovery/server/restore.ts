import { Database } from "bun:sqlite";
import { existsSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { quoted, recoveryFiles, type Row } from "./file";

/** Reads rows of a table in the recovery file, or none if it is absent. */
export type Read = (file: string, table: string) => Iterable<Row>;
type Found = {
  name: string;
  db: Database;
  created: string;
  admin: string;
  full: boolean;
};

function read(db: Database): Read {
  return (file, table) => {
    const name = file + ":" + table;
    return db
      .query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
      .get(name)
      ? db
          .query<Row, []>(`SELECT * FROM ${quoted(name)} ORDER BY rowid`)
          .iterate()
      : [];
  };
}
function inspect(directory: string, name: string): Found | undefined {
  try {
    const db = new Database(join(directory, name), { readonly: true });
    const meta = db
      .query<
        { version: number; created: string; admin: string; full: number },
        []
      >("SELECT * FROM _meta")
      .get();
    if (meta?.version !== 1) throw Error("Unknown version");
    if (!healthy(db)) throw Error("Damaged file");
    return { ...meta, name, db, full: !!meta.full };
  } catch (error) {
    console.warn("Ignoring", name, (error as Error).message);
  }
}
const healthy = (db: Database) =>
  Object.values(db.query<Row, []>("PRAGMA quick_check(1)").get() ?? {})[0] ===
  "ok";
function count(db: Database, name: string) {
  let n = 0;
  try {
    n = db
      .query<{ n: number }, []>(`SELECT count(*) AS n FROM ${quoted(name)}`)
      .get()!.n;
  } catch {}
  return n;
}
function describe({ name, db, created, full }: Found) {
  const records = full
    ? count(db, "workspaces.sqlite:items")
    : count(db, "workspaces.sqlite:sync_outbox") +
      count(db, "workspaces.sqlite:inbox");
  return `  ${name}, saved ${new Date(created).toLocaleString()}, ${
    full
      ? `full backup with ${records} records`
      : `${records} record changes that were not synced`
  }`;
}

/** Whether a database can be replaced without losing anything. */
function state(path: string, used: string) {
  if (!existsSync(path)) return "missing";
  let db: Database | undefined;
  try {
    db = new Database(path, { readwrite: true, create: false });
    if (!healthy(db)) return "damaged";
    return db.query(used).get() ? "used" : "unused";
  } catch (error) {
    return (error as Error).message.startsWith("no such table")
      ? "unused"
      : "damaged";
  } finally {
    db?.close();
  }
}
function administrator(directory: string) {
  const db = new Database(join(directory, "accounts.sqlite"));
  try {
    return db
      .query<{ id: string }, []>(
        "SELECT id FROM user WHERE email=(SELECT adminEmail FROM installation)",
      )
      .all();
  } catch {
    return [];
  } finally {
    db.close();
  }
}
function setAside(path: string) {
  const suffix = ".replaced-" + Date.now();
  for (const end of ["", "-wal", "-shm"])
    if (existsSync(path + end)) renameSync(path + end, path + suffix + end);
}
function recreate(directory: string, file: string, source: Found) {
  const path = join(directory, file);
  const entries = source.db
    .query<{ type: string; name: string; sql: string }, [string]>(
      "SELECT type,name,sql FROM _schema WHERE file=? ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END,rowid",
    )
    .all(file);
  if (!entries.length) return false;
  const next = path + ".new";
  rmSync(next, { force: true });
  const db = new Database(next);
  try {
    db.query("ATTACH DATABASE ? AS recovery").run(join(directory, source.name));
    db.exec("PRAGMA foreign_keys=OFF");
    db.transaction(() => {
      for (const { type, name, sql } of entries) {
        db.exec(sql);
        if (type === "table")
          db.exec(
            `INSERT INTO main.${quoted(name)} SELECT * FROM recovery.${quoted(file + ":" + name)} ORDER BY rowid`,
          );
      }
    })();
    db.exec("DETACH DATABASE recovery");
  } finally {
    db.close();
  }
  setAside(path);
  renameSync(next, path);
  return true;
}

function accepted(found: Found[]) {
  const answer = process.env.LITERALO_RECOVER?.toLowerCase();
  const list = found.map(describe).join("\n");
  if (answer === "yes") return true;
  if (answer !== "no" && process.stdin.isTTY && process.stdout.isTTY) {
    console.log(
      "Literalo ended unexpectedly and saved a recovery file:\n" + list,
    );
    return confirm("Recover it now?");
  }
  console.warn(
    "Recovery files are waiting:\n" +
      list +
      "\nStart Literalo in a terminal to recover them, or set LITERALO_RECOVER=yes.",
  );
  return false;
}

/**
 * Offers files left by an unexpected end. Runs before the databases open, so
 * missing or damaged ones can be rebuilt. `merge` adds the rest afterwards.
 */
export function offerRecovery(directory: string) {
  const found = recoveryFiles(directory)
    .map((name) => inspect(directory, name))
    .filter((file) => !!file)
    .sort((a, b) => b.created.localeCompare(a.created));
  if (!found.length) return;
  if (!accepted(found)) {
    for (const { db } of found) db.close();
    return;
  }
  const used = {
    "accounts.sqlite": "SELECT 1 FROM account WHERE password IS NOT NULL",
    "service-accounts.sqlite": "SELECT 1 FROM service_accounts",
    "workspaces.sqlite": "SELECT 1 FROM items",
  };
  const states = Object.entries(used).map(
    ([file, query]) => [file, state(join(directory, file), query)] as const,
  );
  const fresh = states[0][1] !== "used";
  const placeholder = states[0][1] === "unused" ? administrator(directory) : [];
  for (const [file, now] of states) {
    const replace = fresh
      ? now !== "used"
      : ["missing", "damaged"].includes(now);
    if (!replace) continue;
    // Newest first. An older file fills in only what the newest lacks.
    const restored = found.some((source) => recreate(directory, file, source));
    if (!restored && now === "damaged") setAside(join(directory, file));
    if (restored) console.log("Rebuilt", file, "from the recovery file");
  }
  // Records created before the backup returned follow its administrator.
  if (placeholder.length) {
    const db = new Database(join(directory, "accounts.sqlite"));
    db.exec("CREATE TABLE IF NOT EXISTS former_admins(id TEXT PRIMARY KEY)");
    for (const { id } of placeholder)
      db.query("INSERT OR IGNORE INTO former_admins VALUES(?)").run(id);
    db.close();
  }
  return {
    merge(admin: string, restore: (read: Read) => number) {
      for (const { name, db, admin: owner } of found) {
        if (owner !== admin) {
          console.warn(
            `Kept ${name}. It belongs to a different administrator. Recover it in an empty data directory.`,
          );
          db.close();
          continue;
        }
        const changed = restore(read(db));
        db.close();
        const done = name.replace(".recover.db", ".recovered.db");
        renameSync(join(directory, name), join(directory, done));
        console.log(
          `Recovery finished. ${changed} changes were merged, the rest was already present. You can delete ${done}.`,
        );
      }
    },
  };
}
