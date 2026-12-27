import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";

const specFolders = ["specs", "docs/specs"];
const recordFolders = [
  "docs/adr",
  "docs/adrs",
  "docs/decisions",
  "doc/adr",
  "adr",
];
const largest = 1024 * 1024;
export const sum = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** Git without anything that the repository could make it run. */
function git(folder: string, ...args: string[]) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );
  try {
    const { exitCode, stdout } = Bun.spawnSync(
      [
        ...[
          "git",
          "-c",
          "core.fsmonitor=false",
          "-c",
          "core.hooksPath=/dev/null",
        ],
        ...["-C", folder, ...args],
      ],
      {
        env: { ...env, GIT_OPTIONAL_LOCKS: "0" },
        stderr: "ignore",
        timeout: 10_000,
      },
    );
    return exitCode === 0 ? stdout.toString() : undefined;
  } catch {
    return;
  }
}
export type FolderProblem = "absolute" | "missing" | "repository";
/** The real path of a folder that can be connected, or what is wrong. */
export function checkFolder(
  path: string,
): { folder: string } | { problem: FolderProblem } {
  const full = path.replace(/^~(?=$|[/\\])/, homedir());
  if (!isAbsolute(full)) return { problem: "absolute" };
  try {
    const folder = realpathSync(full);
    if (!statSync(folder).isDirectory()) return { problem: "missing" };
    return git(folder, "rev-parse", "--is-inside-work-tree")?.trim() === "true"
      ? { folder }
      : { problem: "repository" };
  } catch {
    return { problem: "missing" };
  }
}

/** The specs and decision records of a repository. Nothing else is reached. */
export function openFolder(root: string, written: Record<string, string>) {
  const isFolder = (path: string) => {
    try {
      // A link could lead out of the repository.
      return (
        lstatSync(join(root, path)).isDirectory() &&
        realpathSync(join(root, path)) === join(root, ...path.split("/"))
      );
    } catch {
      return false;
    }
  };
  const specs = specFolders.find(isFolder) ?? "specs";
  const list = (path: string) =>
    isFolder(path) ? readdirSync(join(root, path)).sort() : [];
  const records = recordFolders.find((path) =>
    list(path).some((name) => /^\d{2,5}-.*\.md$/.test(name)),
  );
  /** The path if it is a file that may be used, with / as separator. */
  function safe(path: string) {
    const parts = path.split("/");
    if (
      !/\.(md|json)$/.test(path) ||
      parts.some(
        (part) => !part || /^\.{1,2}$/.test(part) || /[\\\0:]/.test(part),
      ) ||
      ![specs, records].some((base) => base && path.startsWith(base + "/"))
    )
      return;
    // The closest folder that exists decides where the file really is.
    let above = dirname(join(root, path));
    while (!existsSync(above) && above !== root) above = dirname(above);
    try {
      if (realpathSync(above) !== above) return;
      if (existsSync(join(root, path)) || isLink(join(root, path)))
        return lstatSync(join(root, path)).isFile() ? path : undefined;
    } catch {
      return;
    }
    return path;
  }
  const isLink = (path: string) => {
    try {
      return lstatSync(path).isSymbolicLink();
    } catch {
      return false;
    }
  };
  const raw = (path: string) => {
    if (!safe(path)) return;
    const full = join(root, path);
    if (!existsSync(full) || statSync(full).size > largest) return;
    return readFileSync(full, "utf8");
  };
  const texts = new Map<string, string | undefined>();
  let dirty: Set<string> | undefined;
  function uncommitted() {
    if (dirty) return dirty;
    const prefix =
      git(root, "rev-parse", "--show-prefix")?.replace(/\n$/, "") ?? "";
    const out = git(
      root,
      ...["status", "--porcelain=v1", "-z", "--untracked-files=all"],
      ...["--no-renames", "--", specs, ...(records ? [records] : [])],
    );
    // Without an answer nothing is safe to write.
    if (out === undefined) throw Error("Git could not read " + root);
    dirty = new Set(
      out
        .split("\0")
        .filter(Boolean)
        .map((line) => line.slice(3))
        .filter((path) => path.startsWith(prefix))
        .map((path) => path.slice(prefix.length)),
    );
    return dirty;
  }
  return {
    specs,
    records,
    list,
    safe,
    /** The text with \n at the end of lines, whatever the file uses. */
    read(path: string) {
      if (!texts.has(path)) texts.set(path, raw(path)?.replace(/\r\n/g, "\n"));
      return texts.get(path);
    },
    /** Somebody else is working on this file. */
    busy(path: string) {
      const now = raw(path);
      return (
        now !== undefined &&
        uncommitted().has(path) &&
        written[path] !== sum(now)
      );
    },
    /** Returns the sum of what it wrote, to know it again. */
    write(path: string, text: string, planned: string | undefined) {
      const old = raw(path);
      if (!safe(path) || old?.replace(/\r\n/g, "\n") !== planned) return;
      const next = old?.includes("\r\n") ? text.replace(/\n/g, "\r\n") : text;
      const full = join(root, ...path.split("/"));
      mkdirSync(dirname(full), { recursive: true });
      const part = full + "." + crypto.randomUUID().slice(0, 8) + ".part";
      try {
        writeFileSync(part, next, { flag: "wx" });
        if (old !== undefined) chmodSync(part, statSync(full).mode);
        renameSync(part, full);
      } finally {
        rmSync(part, { force: true });
      }
      texts.set(path, text);
      return sum(next);
    },
  };
}
export type Folder = ReturnType<typeof openFolder>;
