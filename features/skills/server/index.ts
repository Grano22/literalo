import { homedir } from "node:os";
import { join, relative, sep } from "node:path";
import { parseArgs } from "node:util";
import {
  addressPattern,
  inside,
  installed,
  real,
  remove,
  stateOf,
  write,
  type State,
} from "./folder";
import { filesOf, names as skillNames } from "./templates";

/** Most agents share one folder. It is the convention for all of them. */
const shared = ".agents/skills";
const agents: Record<string, { name: string; folder: string }> = {
  claude: { name: "Claude Code", folder: ".claude/skills" },
  codex: { name: "Codex", folder: shared },
  opencode: { name: "OpenCode", folder: shared },
  gemini: { name: "Gemini CLI", folder: shared },
  copilot: { name: "GitHub Copilot", folder: shared },
  cursor: { name: "Cursor", folder: shared },
};
const help = `Literalo keeps projects, features, tickets and discussions for people and agents.

  literalo                             Start Literalo
  literalo skills install [agent ...]  Teach your agents to use Literalo
  literalo skills list [agent ...]     Show where the skills are installed
  literalo skills remove [agent ...]   Remove the skills
  literalo help                        Show this text

Agents: ${Object.keys(agents).join(", ")}. Without a name, all of them.

  --project        Use the current folder instead of your home folder
  --url <address>  MCP address of your Literalo, if it is not the usual one
  --force          Replace or remove skills that were changed, too`;

class Wrong extends Error {}
function checked(url: string) {
  if (addressPattern.test(url)) return url;
  throw new Wrong(
    "--url needs an address such as http://localhost:4310/mcp, without a token or anything else after it. Skills are often shared, and a token would be, too.",
  );
}
function foldersFor(names: string[], project: boolean) {
  const unknown = names.find((name) => !Object.hasOwn(agents, name));
  if (unknown)
    throw new Wrong(
      `Unknown agent ${unknown}. Use ${Object.keys(agents).join(", ")}.`,
    );
  const base = project ? process.cwd() : homedir();
  const found = new Map<string, { path: string; readers: string[] }>();
  for (const [key, { name, folder }] of Object.entries(agents)) {
    if (names.length && !names.includes(key)) continue;
    const moved = key === "claude" && !project && process.env.CLAUDE_CONFIG_DIR;
    const path = moved ? join(moved, "skills") : join(base, folder);
    const readers = found.get(path)?.readers ?? [];
    found.set(path, { path, readers: [...readers, name] });
  }
  return { base, folders: [...found.values()] };
}
const words: Record<State, string> = {
  missing: "not installed",
  current: "up to date",
  outdated: "another version, install again to update",
  changed: "changed by somebody",
  foreign: "not installed by Literalo",
};
/** What stays as it is, until somebody insists. */
const kept: State[] = ["changed", "foreign"];

function skills(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      project: { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      url: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [action, ...names] = positionals;
  if (values.help) return (console.log(help), 0);
  if (!["install", "list", "remove"].includes(action))
    throw new Wrong(
      action
        ? `Unknown command skills ${action}.`
        : "Add install, list or remove.",
    );
  const { project, force } = values;
  const usual = `http://localhost:${process.env.PORT || 4310}/mcp`;
  const wanted = values.url && checked(values.url);
  const { base, folders } = foldersFor(names, project);
  const seen = new Set<string>();
  let failed = false;
  for (const { path, readers } of folders) {
    const near = relative(base, path);
    const shown = near.startsWith("..") ? path : near;
    console.log(
      (project || shown === path ? "" : "~" + sep) +
        `${shown} for ${readers.join(", ")}`,
    );
    for (const name of skillNames) {
      const folder = join(path, name);
      // An update keeps the address.
      const url = wanted || installed(folder)?.url || usual;
      const files = filesOf(name, url);
      const say = (text: string) => console.log(`  ${name}: ${text}`);
      try {
        // A repository could bring links that lead out of it.
        if (project && !inside(folder, base))
          throw Error("this folder leads out of the project");
        if (seen.has(real(folder))) {
          say("the same folder as above");
          continue;
        }
        seen.add(real(folder));
        const state = stateOf(folder, files);
        const keep = kept.includes(state) && !force;
        if (action === "list")
          say(words[state] + (installed(folder) ? `, for ${url}` : ""));
        else if (action === "remove" && state === "missing") say(words[state]);
        else if (keep) {
          failed = true;
          say(`${words[state]}, so it stays. Use --force to change that.`);
        } else if (action === "remove") {
          remove(folder, files);
          say("removed");
        } else if (state === "current") say(words[state]);
        else {
          write(folder, files, url);
          say(state === "missing" ? "installed" : "updated");
        }
      } catch (error) {
        failed = true;
        say("failed, " + (error as Error).message);
      }
    }
  }
  if (action === "install" && !failed) {
    const chosen = (key: string) => !names.length || names.includes(key);
    const url = wanted || usual;
    const connect = [
      chosen("claude") && `claude mcp add --transport http literalo ${url}`,
      chosen("codex") && `codex mcp add literalo --url ${url}`,
    ].filter(Boolean);
    console.log(
      [
        "\nStart a new session of your agent. If it does not know Literalo yet, connect it:\n",
        ...connect.map((line) => `  ${line}\n`),
        `The address is ${url}. Settings → Self-registration in Literalo shows the configuration for each agent.`,
      ].join("\n"),
    );
  }
  return failed ? 1 : 0;
}
/** Runs a subcommand of the executable and returns its exit code. */
export function command(name: string, args: string[]): number {
  try {
    if (name === "skills") return skills(args);
    if (/^(help|--help|-h)$/.test(name)) return (console.log(help), 0);
    throw new Wrong(`Unknown command ${name}.`);
  } catch (error) {
    const { code } = error as { code?: string };
    if (!(error instanceof Wrong) && !code?.startsWith("ERR_PARSE_ARGS"))
      throw error;
    console.error(
      (error as Error).message + "\nRun literalo help to see all commands.",
    );
    return 2;
  }
}
