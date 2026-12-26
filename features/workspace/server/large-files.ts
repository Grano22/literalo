import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import {
  maxModelSize,
  partSize,
  partsOf,
} from "../../../packages/shared/files";

/** What is not finished may take this much, so nobody fills the disk by it. */
const mostWaiting = 4 * maxModelSize;
const day = 86_400_000;
type Info = { size: number; ready: number };
/** Fills a gap, such as with a part from the external storage. */
type Fetch = (part: number) => Promise<Uint8Array>;

/**
 * Files that are too large for the body of a record. Their parts are read one
 * by one, so no request needs the memory for all of a file.
 */
export function largeFiles(db: Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS files(
      owner TEXT NOT NULL,hash TEXT NOT NULL,size INTEGER NOT NULL,ready INTEGER NOT NULL,added INTEGER NOT NULL,PRIMARY KEY(owner,hash));
    CREATE TABLE IF NOT EXISTS file_parts(
      owner TEXT NOT NULL,hash TEXT NOT NULL,part INTEGER NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(owner,hash,part));
    CREATE INDEX IF NOT EXISTS items_file ON items(owner,json_extract(body,'$.file.blob')) WHERE json_extract(body,'$.file.blob') IS NOT NULL;
  `);
  const info = db.query<Info, [string, string]>(
    "SELECT size,ready FROM files WHERE owner=? AND hash=?",
  );
  const waiting = db.query<{ n: number }, [string, string]>(
    "SELECT coalesce(sum(size),0) AS n FROM files WHERE owner=? AND hash<>? AND ready=0",
  );
  const begin = db.query(
    "INSERT OR IGNORE INTO files(owner,hash,size,ready,added) VALUES(?,?,?,0,?)",
  );
  const put = db.query(
    "INSERT OR REPLACE INTO file_parts(owner,hash,part,bytes) VALUES(?,?,?,?)",
  );
  const get = db.query<{ bytes: Uint8Array }, [string, string, number]>(
    "SELECT bytes FROM file_parts WHERE owner=? AND hash=? AND part=?",
  );
  const count = db.query<{ n: number }, [string, string]>(
    "SELECT count(*) AS n FROM file_parts WHERE owner=? AND hash=?",
  );
  const finish = db.query("UPDATE files SET ready=1 WHERE owner=? AND hash=?");
  const drop = db.transaction((owner: string, hash: string) => {
    db.query("DELETE FROM file_parts WHERE owner=? AND hash=?").run(
      owner,
      hash,
    );
    db.query("DELETE FROM files WHERE owner=? AND hash=?").run(owner, hash);
  });
  const unused = `NOT EXISTS(SELECT 1 FROM items WHERE owner=files.owner AND json_extract(body,'$.file.blob')=files.hash)`;
  const isUnused = db.query<{ hash: string }, [string, string]>(
    `SELECT hash FROM files WHERE owner=? AND hash=? AND ${unused}`,
  );
  const old = db.query<{ owner: string; hash: string }, [number]>(
    `SELECT owner,hash FROM files WHERE added<? AND ${unused}`,
  );
  const lengthOf = (size: number, part: number) =>
    Math.min(partSize, size - part * partSize);
  /** Keeps one part. With the last one, the whole file is checked. */
  async function add(
    owner: string,
    hash: string,
    size: number,
    part: number,
    bytes: Uint8Array,
  ): Promise<"more" | "ready" | "refused" | "full"> {
    if (
      !(
        size > 0 &&
        size <= maxModelSize &&
        part >= 0 &&
        part < partsOf(size)
      ) ||
      bytes.length !== lengthOf(size, part)
    )
      return "refused";
    const known = info.get(owner, hash);
    if (known?.ready) return "ready";
    if (known && known.size !== size) return "refused";
    if (waiting.get(owner, hash)!.n + size > mostWaiting) return "full";
    begin.run(owner, hash, size, Date.now());
    put.run(owner, hash, part, bytes);
    if (count.get(owner, hash)!.n < partsOf(size)) return "more";
    const sum = createHash("sha256");
    for (let i = 0; i < partsOf(size); i++) {
      const row = get.get(owner, hash, i);
      // Another request found it damaged at the same time.
      if (!row) return "refused";
      sum.update(row.bytes);
      // Others are served between two parts.
      await Bun.sleep(0);
    }
    if (sum.digest("hex") !== hash) {
      drop(owner, hash);
      return "refused";
    }
    finish.run(owner, hash);
    return "ready";
  }
  return {
    add,
    ready(owner: string, hash: string) {
      const found = info.get(owner, hash);
      return found?.ready ? found : undefined;
    },
    part: (owner: string, hash: string, part: number) =>
      get.get(owner, hash, part)?.bytes,
    /** Reads part by part. Those that are not here are fetched and kept. */
    stream(owner: string, hash: string, size: number, fetch?: Fetch) {
      let part = 0;
      return new ReadableStream<Uint8Array>(
        {
          async pull(controller) {
            let bytes = get.get(owner, hash, part)?.bytes;
            if (!bytes) {
              bytes = await fetch?.(part);
              if (
                !bytes ||
                (await add(owner, hash, size, part, bytes)) === "refused"
              )
                throw Error("A part of the file is missing or damaged");
            }
            controller.enqueue(bytes);
            if (++part === partsOf(size)) controller.close();
          },
        },
        { highWaterMark: 1 },
      );
    },
    /** Forgets files that no record uses any more. */
    release(owner: string, hashes: string[]) {
      for (const hash of hashes)
        if (isUnused.get(owner, hash)) drop(owner, hash);
    },
    sweep() {
      for (const { owner, hash } of old.all(Date.now() - day))
        drop(owner, hash);
    },
    restore(files: Iterable<unknown>, parts: Iterable<unknown>) {
      type File = Info & { owner: string; hash: string; added: number };
      type Part = { owner: string; hash: string; part: number } & {
        bytes: Uint8Array;
      };
      const fresh = new Set<string>();
      const insert = db.query(
        "INSERT OR IGNORE INTO files(owner,hash,size,ready,added) VALUES(?,?,?,?,?)",
      );
      for (const { owner, hash, size, ready, added } of files as Iterable<File>)
        if (insert.run(owner, hash, size, ready, added).changes)
          fresh.add(owner + hash);
      for (const { owner, hash, part, bytes } of parts as Iterable<Part>)
        if (fresh.has(owner + hash)) put.run(owner, hash, part, bytes);
    },
  };
}
export type LargeFiles = ReturnType<typeof largeFiles>;
/** Which files belong to records that a table still holds. */
export const filesOf = (table: "files" | "file_parts", rows: string[]) =>
  "WHERE " +
  rows
    .map(
      (from) =>
        `EXISTS(SELECT 1 FROM ${from} AND owner=${table}.owner AND json_extract(body,'$.file.blob')=${table}.hash)`,
    )
    .join(" OR ");
