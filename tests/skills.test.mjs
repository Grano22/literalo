// Set LITERALO_BINARY to test the executable instead of the source.
import { afterEach, beforeEach, expect, test } from "bun:test";
// prettier-ignore
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { choices, fields } from "../packages/shared";

const program = process.env.LITERALO_BINARY
  ? [resolve(process.env.LITERALO_BINARY)]
  : [process.execPath, resolve("server.ts")];
const names = ["literalo", "literalo-import-specs", "literalo-sync-specs"];
let home, project;
beforeEach(() => {
  // The real one, because macOS keeps temporary files behind a link.
  const base = realpathSync(mkdtempSync(join(tmpdir(), "lit-skills-")));
  [home, project] = [join(base, "home"), join(base, "project")];
  mkdirSync(home);
  mkdirSync(project);
});
afterEach(() => rmSync(resolve(home, ".."), { recursive: true, force: true }));
function run(line, env = {}) {
  const { exitCode, stdout, stderr } = Bun.spawnSync(
    [...program, ...line.split(" ")],
    {
      cwd: project,
      // Nothing of this computer may be found or changed.
      env: { PATH: process.env.PATH, HOME: home, ...env },
    },
  );
  return { code: exitCode, out: stdout.toString(), err: stderr.toString() };
}
const skill = (folder, name) => join(folder, "skills", name, "SKILL.md");
const read = (path) => readFileSync(path, "utf8");
const all = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((x) => x.isFile())
    .map((x) => join(x.parentPath, x.name));
const frontmatter = (text) =>
  Bun.YAML.parse(/^---\n([^]*?)\n---\n/.exec(text)[1]);

test("one command installs all skills for all agents", () => {
  const { code, out } = run("skills install");
  expect(code).toBe(0);
  for (const agent of ["Claude Code", "Codex", "OpenCode", "Gemini", "Cursor"])
    expect(out).toContain(agent);
  for (const folder of [".claude", ".agents"])
    for (const name of names)
      expect(read(skill(join(home, folder), name))).toContain("name: " + name);
  expect(readdirSync(project)).toEqual([]);
  // No workspace is made, and nothing is left behind.
  expect(existsSync(join(home, ".literalo"))).toBe(false);
  expect(all(join(home, ".agents")).filter((x) => x.endsWith(".tmp"))).toEqual(
    [],
  );
  expect(run("skills install").out).toContain("up to date");
  expect(run("skills remove").code).toBe(0);
  for (const folder of [".claude", ".agents"])
    expect(readdirSync(join(home, folder, "skills"))).toEqual([]);
});

test("agents, project and folder of Claude Code are chosen", () => {
  expect(run("skills install codex opencode --project").code).toBe(0);
  expect(readdirSync(project)).toEqual([".agents"]);
  const moved = join(home, "elsewhere");
  expect(run("skills install claude", { CLAUDE_CONFIG_DIR: moved }).code).toBe(
    0,
  );
  expect(existsSync(skill(moved, names[0]))).toBe(true);
  expect(existsSync(join(home, ".claude"))).toBe(false);
});

test("every skill has complete and valid metadata", () => {
  run("skills install codex");
  for (const name of names) {
    const folder = join(home, ".agents/skills", name);
    const text = read(join(folder, "SKILL.md"));
    const data = frontmatter(text);
    // https://agentskills.io/specification
    expect(Object.keys(data)).toEqual([
      ...["name", "description", "license", "compatibility", "metadata"],
      "allowed-tools",
    ]);
    expect(data.name).toBe(name);
    expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(data.description.length).toBeLessThanOrEqual(1024);
    expect(data.description).toContain("Use when");
    expect(data.license).toBe("MIT");
    expect(data.compatibility.length).toBeLessThanOrEqual(500);
    // Text, because the specification allows nothing else.
    expect(data.metadata).toEqual({
      author: "literalo",
      version: expect.stringMatching(/^\d+\.\d+$/),
    });
    expect(text.split("\n").length).toBeLessThan(500);
    expect(read(join(folder, "LICENSE.txt"))).toStartWith("MIT License");
    const codex = Bun.YAML.parse(read(join(folder, "agents/openai.yaml")));
    expect(codex.interface.default_prompt).toContain("$" + name);
    expect(codex.dependencies.tools[0].url).toBe("http://localhost:4310/mcp");
    // Files that are mentioned exist, and no placeholder is left.
    for (const [, path] of text.matchAll(/\]\((?!https?:)([^)]+)\)/g))
      expect(existsSync(join(folder, path))).toBe(true);
    for (const path of all(folder)) expect(read(path)).not.toContain("{{");
  }
});

test("skills only name tools, fields and values that Literalo has", () => {
  run("skills install codex");
  const server = read("features/mcp/server/index.ts");
  const kinds = Object.keys(fields).map((x) => x.toLowerCase());
  const tools = new Set([
    ...kinds.flatMap((x) => [`list_${x}s`, `get_${x}`, `save_${x}`]),
    ...[...server.matchAll(/tool\(\s*"([a-z_]+)"/g)].map(([, name]) => name),
    ...[
      ...read("features/specs/server/index.ts").matchAll(
        /name: "([a-z]+_[a-z_]+)"/g,
      ),
    ].map(([, name]) => name),
  ]);
  expect(tools.has("patch_feature")).toBe(true);
  const known = new Set(Object.values(fields).flat());
  const values = new Set(Object.values(choices).flat());
  for (const path of all(join(home, ".agents/skills"))) {
    if (!path.endsWith(".md")) continue;
    const text = read(path);
    for (const [, name] of text.matchAll(/mcp__literalo__([a-z_]+)/g))
      expect(tools).toContain(name);
    for (const [, name] of text.matchAll(
      /`((?:list|get|save|create|patch|delete|resume|react|preview|apply)_[a-z_]+)`/g,
    ))
      expect(tools).toContain(name);
    if (path.endsWith("mapping.md")) {
      for (const [, name] of text.matchAll(/`([A-Z][A-Za-z ]+)`/g))
        expect(known).toContain(name);
      for (const [, value] of text.matchAll(/\| "([^"]+)"/g))
        expect(values).toContain(value);
      // Every status and type has a place in the tables.
      for (const value of [...choices.Status, ...choices["Thread type"]])
        expect(text).toContain(`"${value}"`);
    }
  }
  // Nothing that writes is allowed in advance.
  for (const name of names)
    expect(
      frontmatter(read(skill(join(home, ".agents"), name)))["allowed-tools"],
    ).not.toMatch(/save|create|patch|delete|resume|react/);
});

test("changes of people and skills of others stay", () => {
  run("skills install");
  const mine = skill(join(home, ".claude"), "literalo");
  writeFileSync(mine, "mine");
  const other = skill(join(home, ".agents"), "literalo");
  rmSync(join(home, ".agents/skills/literalo/.literalo.json"));
  for (const action of ["install", "remove claude"]) {
    const { code, out } = run("skills " + action);
    expect(code).toBe(1);
    expect(out).toContain("changed by somebody");
    expect(read(mine)).toBe("mine");
  }
  expect(run("skills list").out).toContain("not installed by Literalo");
  expect(run("skills install --force").code).toBe(0);
  expect(read(mine)).toContain("name: literalo");
  expect(read(other)).toContain("name: literalo");
  // Notes that somebody put beside it are never removed.
  const note = join(home, ".claude/skills/literalo/note.md");
  writeFileSync(note, "note");
  expect(run("skills remove").code).toBe(0);
  expect(all(join(home, ".claude"))).toEqual([note]);
});

test("an update brings new files, removes old ones and keeps the address", () => {
  const at = "http://localhost:4311/mcp";
  run("skills install codex --url " + at);
  const folder = join(home, ".agents/skills/literalo");
  const [file, list] = [join(folder, "old.md"), join(folder, ".literalo.json")];
  const text = "from an older version";
  const record = JSON.parse(read(list));
  record.files["old.md"] = new Bun.CryptoHasher("sha256")
    .update(text)
    .digest("hex");
  writeFileSync(file, text);
  writeFileSync(list, JSON.stringify(record));
  rmSync(join(folder, "LICENSE.txt"));
  expect(run("skills list codex").out).toContain("another version");
  expect(run("skills install codex").out).toContain("literalo: updated");
  expect(existsSync(file)).toBe(false);
  expect(existsSync(join(folder, "LICENSE.txt"))).toBe(true);
  expect(read(join(folder, "SKILL.md"))).toContain(at);
  expect(run("skills list codex").out).toContain("up to date, for " + at);
});

test("links are followed at home, but never out of a project", () => {
  // Some people keep one folder for all agents.
  mkdirSync(join(home, ".agents/skills"), { recursive: true });
  mkdirSync(join(home, ".claude"));
  symlinkSync(join(home, ".agents/skills"), join(home, ".claude/skills"));
  expect(run("skills install").out).toContain("the same folder as above");

  const outside = join(home, "outside");
  mkdirSync(outside);
  symlinkSync(outside, join(project, ".claude"));
  mkdirSync(join(project, ".agents/skills/literalo"), { recursive: true });
  symlinkSync(outside, join(project, ".agents/skills/literalo/agents"));
  const { code, out } = run("skills install --project --force");
  expect(code).toBe(1);
  expect(out).toContain("leads out of the project");
  expect(out).toContain("leads to another folder");
  expect(readdirSync(outside)).toEqual([]);
});

test("a list from a repository cannot remove other files", () => {
  const folder = join(project, ".agents/skills/literalo");
  mkdirSync(folder, { recursive: true });
  const victim = join(project, "victim.txt");
  writeFileSync(victim, "x");
  const sum = new Bun.CryptoHasher("sha256").update("x").digest("hex");
  for (const path of ["../../../victim.txt", victim]) {
    writeFileSync(
      join(folder, ".literalo.json"),
      JSON.stringify({
        url: "http://localhost:4310/mcp",
        files: { [path]: sum },
      }),
    );
    run("skills remove --project --force");
    expect(existsSync(victim)).toBe(true);
    mkdirSync(folder, { recursive: true });
  }
});

test("wrong input is refused and tells what to do", () => {
  for (const line of [
    ...["skils", "skills", "skills instal", "skills install vim", "--port"],
    ...["skills install --forse", "skills install constructor"],
    ...["skills install --url ftp://a/mcp", "skills install --url"],
    "skills install --url http://localhost:4310/mcp?token=secret",
    "skills install --url http://name:secret@localhost:4310/mcp",
  ]) {
    const { code, out, err } = run(line);
    expect([line, code, out]).toEqual([line, 2, ""]);
    expect(err).toContain("literalo help");
    expect(err).not.toContain("secret");
  }
  // Bun may keep a folder of its own there.
  const made = readdirSync(home).filter((x) => /^\.(?!bun$)/.test(x));
  expect(made).toEqual([]);
  expect(run("help").out).toContain("literalo skills install");
  expect(run("--help").code).toBe(0);
});
