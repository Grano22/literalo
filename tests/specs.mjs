// The spec sync through the server: who may connect a folder and write to it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { addMember, end, endAll, project, start } from "./server.mjs";

const home = mkdtempSync(join(tmpdir(), "lit-specs-"));
// Windows has short names for long folders, which only this one resolves.
const root = realpathSync.native(mkdtempSync(join(tmpdir(), "lit-repo-")));
const password = randomUUID();
const git = (...args) =>
  spawnSync("git", [
    ...[
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@t.invalid",
      "-c",
      "commit.gpgsign=false",
      ...["-c", "core.fsmonitor=false"],
    ],
    ...["-C", root, ...args],
  ]).stdout.toString();
const read = (path) => readFileSync(join(root, path), "utf8");
try {
  mkdirSync(join(root, "specs/001-maps"), { recursive: true });
  writeFileSync(
    join(root, "specs/README.md"),
    "# Specs\n\n- [001 Maps](001-maps/spec.md)\n",
  );
  writeFileSync(
    join(root, "specs/001-maps/spec.md"),
    "# Maps\n\n## Acceptance criteria\n\n- **AC1** It opens.\n",
  );
  writeFileSync(
    join(root, "specs/001-maps/tasks.md"),
    "# Tasks\n\n- [ ] Draw\n",
  );
  // A repository must not make Literalo run something.
  const marker = join(home, "ran");
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "first");
  git("config", "core.fsmonitor", "touch " + marker + "; false");

  let server = await start(home, 4376);
  let admin = server.client();
  await admin.post("/account/setup", { token: server.setup, password });
  await admin.signIn("admin@literalo.invalid", password);
  const app = { ...project("App"), data: { Locations: root } };
  const second = project("Second");
  const maps = {
    ...project("Maps"),
    kind: "Feature",
    parent: app.id,
    data: { "Mentioned in": "specs/001-maps/spec.md" },
  };
  const ticket = (title, data = {}) => ({
    ...project(title),
    kind: "Ticket",
    parent: app.id,
    data: { Status: "Draft", Feature: maps.id, ...data },
  });
  const draw = ticket("Draw");
  for (const item of [app, second, maps, draw])
    assert.equal(await admin.save(item), "saved");
  const ask = async (client, method = "GET", body, id = app.id) => {
    const response = await client.call("/plugins/specs/" + id, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, ...(text ? JSON.parse(text) : {}) };
  };

  // It is on from the start, but a location alone connects nothing.
  const { plugins } = await (await admin.call("/plugins")).json();
  assert.deepEqual(
    plugins.map(({ id, enabled, bundled }) => [id, enabled, bundled]),
    [["specs", true, true]],
  );
  assert.equal((await ask(admin)).folder, null);
  addMember(home, "member@literalo.invalid");
  const member = server.client();
  await member.signIn("member@literalo.invalid", password);
  assert.equal((await ask(member)).status, 403);
  assert.equal((await ask(member, "PUT", { folder: root })).status, 403);
  assert.equal((await ask(server.client())).status, 401);
  for (const [folder, problem] of [
    ["specs", "absolute"],
    [join(root, "none"), "missing"],
    [home, "repository"],
  ])
    assert.equal((await ask(admin, "PUT", { folder })).problem, problem);
  assert.equal(
    (await ask(admin, "PUT", { folder: root }, randomUUID())).status,
    404,
  );

  const connected = await ask(admin, "PUT", { folder: root });
  assert.deepEqual(
    [connected.folder, connected.tracked, connected.changes],
    [root, false, []],
  );
  assert.equal(git("status", "--short"), "");
  assert.equal(existsSync(marker), false);

  // A new ticket: seen, chosen, written, and not committed.
  await admin.save(ticket("Zoom"));
  const { changes } = await ask(admin);
  assert.equal(changes.length, 1);
  assert.match(changes[0].file.diff[0].text, /\+ - \[ \] Zoom/);
  const choice = {
    id: changes[0].id,
    side: "file",
    token: changes[0].file.token,
  };
  assert.equal(
    (await ask(admin, "POST", { changes: [{ ...choice, side: "both" }] }))
      .status,
    400,
  );
  const stale = await ask(admin, "POST", {
    changes: [{ ...choice, token: "0".repeat(64) }],
  });
  assert.equal(stale.outcomes[0].result, "changed");
  assert.doesNotMatch(read("specs/001-maps/tasks.md"), /Zoom/);
  const done = await ask(admin, "POST", { changes: [choice] });
  assert.deepEqual([done.outcomes[0].result, done.changes], ["done", []]);
  assert.equal(
    read("specs/001-maps/tasks.md"),
    "# Tasks\n\n- [ ] Draw\n- [ ] Zoom\n",
  );
  assert.equal(git("log", "--oneline").trim().split("\n").length, 1);
  assert.equal(git("diff", "--cached", "--name-only"), "");
  assert.deepEqual(
    Object.keys(JSON.parse(read("specs/.literalo.json")).links).length,
    3,
  );

  // Another project cannot take the same specs.
  assert.equal(
    (await ask(admin, "PUT", { folder: root }, second.id)).problem,
    "project",
  );

  // Agents need the permission, and see only their projects.
  const agent = async (scopes, projects = "*") => {
    const made = await admin.post("/service-accounts", {
      name: "Agent",
      projects,
      scopes,
    });
    const { token } = await made.json();
    const client = new Client({ name: "spec-test", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(server.origin + "/mcp"), {
        requestInit: { headers: { Authorization: "Bearer " + token } },
      }),
    );
    return async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      return result.isError
        ? { error: result.content[0].text }
        : result.structuredContent;
    };
  };
  const kinds = ["Project", "Feature", "Ticket", "Discussion", "Comment"];
  const records = kinds.flatMap((kind) => [kind + ":read", kind + ":write"]);
  const without = await agent(records);
  assert.ok(
    (await without("preview_spec_changes", { projectId: app.id })).error,
  );
  const other = await agent([...records, "Files:write"], [second.id]);
  assert.equal(
    (await other("preview_spec_changes", { projectId: app.id })).result,
    "refused",
  );
  const reader = await agent([
    ...kinds.map((kind) => kind + ":read"),
    "Files:write",
  ]);
  assert.ok(
    (await reader("apply_spec_changes", { projectId: app.id, changes: [] }))
      .error,
  );
  const writer = await agent([...records, "Files:write"]);
  await writer("create_ticket", {
    id: randomUUID(),
    requestKey: randomUUID(),
    projectId: app.id,
    title: "Rotate",
    data: { Feature: maps.id },
  });
  const seen = await writer("preview_spec_changes", { projectId: app.id });
  assert.deepEqual(
    seen.changes.map(({ kind, title }) => [kind, title]),
    [["ticket", "Rotate"]],
  );
  const applied = await writer("apply_spec_changes", {
    projectId: app.id,
    changes: [
      {
        id: seen.changes[0].id,
        side: "file",
        token: seen.changes[0].file.token,
      },
    ],
  });
  assert.equal(applied.outcomes[0].result, "done");
  assert.match(read("specs/001-maps/tasks.md"), /- \[ \] Rotate\n$/);
  const missing = await writer("preview_spec_changes", {
    projectId: second.id,
  });
  assert.match(missing.reason, /administrator/);

  // Many new features at once: each has its number and its row.
  for (const title of ["Tracks", "Harbours", "Weather"])
    await admin.save({ ...project(title), kind: "Feature", parent: app.id });
  const fresh = (await ask(admin)).changes;
  const all = await ask(admin, "POST", {
    changes: fresh.map(({ id, file }) => ({
      id,
      side: "file",
      token: file.token,
    })),
  });
  assert.deepEqual(
    all.outcomes.map(({ result }) => result),
    ["done", "done", "done"],
  );
  assert.deepEqual(all.changes, []);
  assert.equal(read("specs/README.md").match(/^- \[00[1-4] /gm).length, 4);

  // The folder and what Literalo wrote are known after a restart.
  await end(server);
  server = await start(home, 4376);
  admin = server.client();
  await admin.signIn("admin@literalo.invalid", password);
  await admin.save(ticket("Print"));
  assert.equal((await ask(admin)).changes[0].file.blocked, undefined);
  writeFileSync(join(root, "specs/.literalo.json"), "<<<<<<< mine");
  assert.equal((await ask(admin)).problem, "state");
  rmSync(join(root, ".git"), { recursive: true });
  assert.equal((await ask(admin)).problem, "folder");
  assert.equal((await ask(admin, "PUT", { folder: "" })).folder, null);
  assert.equal(existsSync(marker), false);
  console.log("Spec sync passed");
} finally {
  await endAll();
  for (const path of [home, root])
    rmSync(path, { recursive: true, force: true, maxRetries: 10 });
}
