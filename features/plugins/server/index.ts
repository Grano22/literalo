import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { item, type Author, type Item } from "../../../packages/shared";
import type {
  BundledPlugin,
  Caller,
  PluginCode,
  PluginHost,
  PluginManifest,
  PluginTool,
  Result,
  RunningPlugin,
} from "../../../packages/shared/plugin";

type Workspace = {
  list(owner: string): Promise<Item[]>;
  save(owner: string, key: string, item: Item, by: Author): Promise<Result>;
  patch(
    owner: string,
    key: string,
    id: string,
    change: Parameters<PluginHost["patch"]>[2],
    by: Author,
  ): Promise<Result>;
};
type Entry = PluginManifest & {
  id: string;
  bundled: boolean;
  enabled: boolean;
  load(): Promise<PluginCode>;
};
const idPattern = /^[a-z0-9][a-z0-9-]{0,39}$/;
const manifest = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(500),
  version: z.string().trim().min(1).max(40),
});
const change = z.object({ id: z.string().max(40), enabled: z.boolean() });
const empty = (status: number) => new Response(null, { status });

/** Runs bundled plugins and those in the folder `plugins` of Literalo. */
export function plugins(
  directory: string,
  bundled: BundledPlugin[],
  workspace: Workspace,
  adminId: string,
) {
  const db = new Database(join(directory, "plugins.sqlite"));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS plugins(id TEXT PRIMARY KEY, enabled INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS plugin_values(
      plugin TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(plugin,key)
    )`);
  const choice = db.query<{ enabled: number }, [string]>(
    "SELECT enabled FROM plugins WHERE id=?",
  );
  const choose = db.query(
    "INSERT INTO plugins(id,enabled) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled",
  );
  const read = db.query<{ value: string }, [string, string]>(
    "SELECT value FROM plugin_values WHERE plugin=? AND key=?",
  );
  const write = db.query(
    "INSERT INTO plugin_values(plugin,key,value) VALUES(?,?,?) ON CONFLICT(plugin,key) DO UPDATE SET value=excluded.value",
  );
  const folder = join(directory, "plugins");
  const running = new Map<string, RunningPlugin>();
  const failed = new Set<string>();

  function all(): Entry[] {
    const found: Entry[] = bundled.map((plugin) => ({
      ...plugin,
      bundled: true,
      load: async () => plugin,
    }));
    let names: string[] = [];
    try {
      names = readdirSync(folder).sort();
    } catch {
      // There are no own plugins.
    }
    for (const id of names) {
      if (!idPattern.test(id) || found.some((x) => x.id === id)) continue;
      try {
        // Only the description is read. The code waits for the administrator.
        found.push({
          ...manifest.parse(
            JSON.parse(readFileSync(join(folder, id, "plugin.json"), "utf8")),
          ),
          id,
          bundled: false,
          enabled: false,
          load: async () =>
            (await import(pathToFileURL(join(folder, id, "index.js")).href))
              .default,
        });
      } catch {
        console.error("Not a plugin, plugin.json is missing or wrong:", id);
      }
    }
    return found.map((entry) => {
      const chosen = choice.get(entry.id);
      return { ...entry, enabled: chosen ? !!chosen.enabled : entry.enabled };
    });
  }
  const hostOf = (id: string): PluginHost => ({
    z,
    list: (owner) => workspace.list(owner),
    save: ({ owner, by }, value) =>
      workspace.save(owner, crypto.randomUUID(), item.parse(value), by),
    patch: ({ owner, by }, record, value) =>
      workspace.patch(owner, crypto.randomUUID(), record, value, by),
    get(key) {
      const row = read.get(id, key);
      return row ? JSON.parse(row.value) : undefined;
    },
    set: (key, value) => void write.run(id, key, JSON.stringify(value ?? null)),
  });
  async function start(entry: Entry) {
    try {
      const plugin = await (await entry.load()).start(hostOf(entry.id));
      for (const { name, needs } of plugin.tools ?? [])
        if (!needs.length) throw Error(`The tool ${name} needs no permission`);
      running.set(entry.id, plugin);
      failed.delete(entry.id);
    } catch (error) {
      failed.add(entry.id);
      console.error("The plugin did not start:", entry.id, error);
    }
  }
  async function stop(id: string) {
    const plugin = running.get(id);
    running.delete(id);
    failed.delete(id);
    try {
      await plugin?.stop?.();
    } catch (error) {
      console.error("The plugin did not stop cleanly:", id, error);
    }
  }
  // Two quick clicks must not start a plugin twice.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>) => {
    const next = last.then(work);
    last = next.catch(() => {});
    return next;
  };
  const callerOf = (
    owner: string,
    by: Author,
    projects: "*" | string[] = "*",
  ): Caller => ({
    owner,
    by: { id: by.id, name: by.name },
    admin: owner === adminId,
    may: (id) => projects === "*" || projects.includes(id),
  });
  async function manage(request: Request, caller: Caller) {
    if (!caller.admin) return empty(403);
    if (request.method === "PUT") {
      const body = change.safeParse(await request.json().catch(() => null));
      if (!body.success) return empty(400);
      const { id, enabled } = body.data;
      const entry = all().find((x) => x.id === id);
      if (!entry) return empty(404);
      await inTurn(async () => {
        choose.run(id, Number(enabled));
        if (!enabled) await stop(id);
        else if (!running.has(id)) await start(entry);
      });
    } else if (request.method !== "GET") return empty(405);
    return Response.json({
      folder,
      plugins: all().map(({ load, ...entry }) => ({
        id: entry.id,
        name: entry.name,
        description: entry.description,
        version: entry.version,
        bundled: entry.bundled,
        enabled: entry.enabled,
        failed: failed.has(entry.id),
      })),
    });
  }
  return {
    start: () =>
      inTurn(async () => {
        for (const entry of all()) if (entry.enabled) await start(entry);
      }),
    /** The tools that an agent of this owner may see. */
    tools(owner: string): PluginTool[] {
      return [...running.values()]
        .flatMap(({ tools }) => tools ?? [])
        .filter(({ admin }) => !admin || owner === adminId);
    },
    callerOf,
    async handle(request: Request, path: string, owner: string, by: Author) {
      if (Number(request.headers.get("content-length")) > 65536)
        return empty(413);
      const caller = callerOf(owner, by);
      const [, id, rest = ""] =
        /^\/plugins\/([a-z0-9-]+)(\/.*)?$/.exec(path) ?? [];
      if (!id)
        return path === "/plugins" ? manage(request, caller) : empty(404);
      return (
        running.get(id)?.handle?.(request, rest.slice(1), caller) ?? empty(404)
      );
    },
  };
}
