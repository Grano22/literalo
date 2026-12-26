// Plugins of people: found, turned on without a restart, and kept apart.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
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

const home = mkdtempSync(join(tmpdir(), "lit-plugins-"));
const password = randomUUID();
const loaded = join(home, "loaded");
function own(
  id,
  code,
  manifest = { name: id, description: "A test", version: "1" },
) {
  mkdirSync(join(home, "plugins", id), { recursive: true });
  writeFileSync(
    join(home, "plugins", id, "plugin.json"),
    JSON.stringify(manifest),
  );
  writeFileSync(join(home, "plugins", id, "index.js"), code);
}
own(
  "counter",
  `import { appendFileSync } from "node:fs";
  appendFileSync(${JSON.stringify(loaded)}, "x");
  export default { start(host) {
    const tool = (name, needs) => ({ name, needs, read: true, description: "Count",
      input: host.z.object({ projectId: host.z.uuid() }),
      run: async ({ projectId }, caller) => ({ may: caller.may(projectId), by: caller.by.name,
        count: (await host.list(caller.owner)).length }) });
    return {
      tools: [tool("count_records", ["Project:read"]), tool("count_files", ["Files:write"]), tool("who_am_i", ["Project:read"])],
      async handle(request, path, caller) {
        host.set("visits", (host.get("visits") ?? 0) + 1);
        return Response.json({ path, admin: caller.admin, visits: host.get("visits") });
      },
    };
  } };`,
);
own("broken", "export default { start() { throw Error('no') } }");
own("wrong", "", { name: "" });
try {
  let server = await start(home, 4377);
  let admin = server.client();
  await admin.post("/account/setup", { token: server.setup, password });
  await admin.signIn("admin@literalo.invalid", password);
  const call = async (client, body) => {
    const response = await client.call("/plugins", {
      method: body ? "PUT" : "GET",
      headers: { "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    return response.ok ? (await response.json()).plugins : response.status;
  };
  const state = (list, id) => list.find((x) => x.id === id);

  // Own plugins are listed, but their code waits.
  const listed = await call(admin);
  assert.equal(state(listed, "counter").enabled, false);
  assert.equal(state(listed, "wrong"), undefined);
  assert.equal(existsSync(loaded), false);
  assert.equal((await admin.call("/plugins/counter/a")).status, 404);

  // Only the administrator decides, and never from another page.
  addMember(home, "member@literalo.invalid");
  const member = server.client();
  await member.signIn("member@literalo.invalid", password);
  assert.equal(await call(member), 403);
  assert.equal(await call(member, { id: "counter", enabled: true }), 403);
  assert.equal(await call(server.client()), 401);
  const foreign = await admin.call("/plugins", {
    method: "PUT",
    headers: { origin: "http://elsewhere.invalid" },
    body: JSON.stringify({ id: "counter", enabled: true }),
  });
  assert.equal(foreign.status, 403);
  assert.equal(await call(admin, { id: "../x", enabled: true }), 404);

  const record = project("Counted");
  assert.equal(await admin.save(record), "saved");
  const agent = async (scopes, projects = "*") => {
    const made = await admin.post("/service-accounts", {
      ...{ name: "Agent", projects, scopes },
    });
    const { token } = await made.json();
    return async (name, args) => {
      const client = new Client({ name: "plugin-test", version: "1.0.0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL(server.origin + "/mcp"), {
          requestInit: { headers: { Authorization: "Bearer " + token } },
        }),
      );
      const { tools } = await client.listTools();
      const result = name && (await client.callTool({ name, arguments: args }));
      await client.close();
      return result ?? tools.map((x) => x.name);
    };
  };
  const reader = await agent(["Project:read"]);
  const writer = await agent(["Project:read", "Files:write"], [record.id]);
  assert.ok(!(await reader()).includes("count_records"));

  const on = await call(admin, { id: "counter", enabled: true });
  assert.deepEqual(
    [state(on, "counter").enabled, state(on, "counter").failed],
    [true, false],
  );
  const broken = await call(admin, { id: "broken", enabled: true });
  assert.equal(state(broken, "broken").failed, true);
  assert.equal(state(broken, "counter").failed, false);

  // Tools follow the permissions, and names of Literalo stay its own.
  const visible = await reader();
  assert.ok(visible.includes("count_records"));
  assert.ok(!visible.includes("count_files"));
  assert.equal(visible.filter((name) => name === "who_am_i").length, 1);
  assert.ok((await writer()).includes("count_files"));
  const counted = await writer("count_files", { projectId: record.id });
  assert.deepEqual(counted.structuredContent, {
    may: true,
    by: "Agent",
    count: 1,
  });
  const other = await writer("count_files", { projectId: randomUUID() });
  assert.equal(other.structuredContent.may, false);
  assert.ok((await reader("count_records", { projectId: "x" })).isError);
  assert.ok((await reader("who_am_i", {})).structuredContent.account);

  const visit = async (client) =>
    (await client.call("/plugins/counter/a/b")).json();
  assert.deepEqual(await visit(admin), { path: "a/b", admin: true, visits: 1 });
  assert.equal((await visit(member)).admin, false);

  // The choice and the settings of a plugin survive a restart.
  await end(server);
  server = await start(home, 4377);
  admin = server.client();
  await admin.signIn("admin@literalo.invalid", password);
  assert.equal((await visit(admin)).visits, 3);
  const off = await call(admin, { id: "counter", enabled: false });
  assert.equal(state(off, "counter").enabled, false);
  assert.equal((await admin.call("/plugins/counter/a")).status, 404);
  assert.ok(!(await reader()).includes("count_records"));
  console.log("Plugins passed");
} finally {
  await endAll();
  rmSync(home, { recursive: true, force: true });
}
