import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { z } from "zod";
import type { Files } from "./templates";

/**
 * missing: not there. current: as in this executable. outdated: from another
 * version. changed: somebody edited it. foreign: Literalo did not install it.
 */
export type State = "missing" | "current" | "outdated" | "changed" | "foreign";

const list = ".literalo.json";
/** Without a name, password or token. */
export const addressPattern = /^https?:\/\/[\w.:[\]-]+(\/[\w./-]*)?$/;
const record = z.object({
  /** The Literalo that the skill leads to. */
  url: z.string().refine((url) => addressPattern.test(url)),
  // A repository can bring this file, so a path must not lead out of the skill.
  files: z.record(
    z.string().regex(/^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/),
    z.string(),
  ),
});
const sum = (text: string | Buffer) =>
  createHash("sha256").update(text).digest("hex");

/** Where a path really is, also when its end does not exist yet. */
export function real(path: string): string {
  // A link that leads nowhere exists, but has no real path.
  if (existsSync(path)) return realpathSync(path);
  const parent = dirname(path);
  return parent === path ? path : join(real(parent), basename(path));
}
export const inside = (path: string, folder: string) =>
  (real(path) + sep).startsWith(real(folder) + sep);

export function installed(folder: string) {
  try {
    const text = readFileSync(join(folder, list), "utf8");
    return record.parse(JSON.parse(text));
  } catch {
    return;
  }
}
function sumOf(path: string) {
  try {
    return sum(readFileSync(path));
  } catch {
    return;
  }
}
export function stateOf(folder: string, files: Files): State {
  if (!lstatSync(folder, { throwIfNoEntry: false })) return "missing";
  const known = installed(folder)?.files;
  if (!known) return "foreign";
  let state: State = "current";
  for (const path of new Set([...Object.keys(known), ...Object.keys(files)])) {
    const now = sumOf(join(folder, path));
    // A file that somebody removed is put back.
    if (now && now !== known[path]) return "changed";
    if (!now || !(path in files) || now !== sum(files[path]))
      state = "outdated";
  }
  return state;
}
/** Removes a file and the folders that are empty without it. */
function drop(folder: string, path: string) {
  if (!inside(dirname(join(folder, path)), folder)) return;
  rmSync(join(folder, path), { force: true });
  for (let at = dirname(path); at !== "."; at = dirname(at))
    try {
      rmdirSync(join(folder, at));
    } catch {
      return;
    }
}
export function write(folder: string, files: Files, url: string) {
  mkdirSync(folder, { recursive: true });
  for (const path of Object.keys(installed(folder)?.files ?? {}))
    if (!(path in files)) drop(folder, path);
  const all = {
    ...files,
    // Written last, so a stopped installation is not taken for a complete one.
    [list]:
      JSON.stringify(
        {
          note: "Written by literalo skills install. It tells updates from your changes.",
          url,
          files: Object.fromEntries(
            Object.entries(files).map(([path, text]) => [path, sum(text)]),
          ),
        },
        null,
        2,
      ) + "\n",
  };
  for (const [path, text] of Object.entries(all)) {
    const target = join(folder, path);
    // Checked first, because folders would be created behind a link.
    if (!inside(dirname(target), folder))
      throw Error(dirname(target) + " leads to another folder");
    mkdirSync(dirname(target), { recursive: true });
    // Agents never read half a file, and a link is replaced, not followed.
    const fresh = join(dirname(target), `.${randomUUID()}.tmp`);
    try {
      writeFileSync(fresh, text, { flag: "wx" });
      renameSync(fresh, target);
    } finally {
      rmSync(fresh, { force: true });
    }
  }
}
/** Files that Literalo did not write stay, and so does the folder then. */
export function remove(folder: string, files: Files) {
  for (const path of Object.keys(installed(folder)?.files ?? files))
    drop(folder, path);
  rmSync(join(folder, list), { force: true });
  try {
    rmdirSync(folder);
  } catch {}
}
