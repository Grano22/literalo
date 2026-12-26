// Makes the calls that the skill literalo-import-specs asks for, so that its
// instructions and tables stay true. It cannot test how well a model reads them.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { endAll, start } from "./server.mjs";

const home = mkdtempSync(join(tmpdir(), "lit-import-"));
const password = randomUUID();
const guide = readFileSync(
  "features/skills/templates/literalo-import-specs/references/mapping.md",
  "utf8",
);
/** The last column of a table in the guide. */
const column = (heading) => {
  const part = guide.slice(
    guide.indexOf(`| In the files`, guide.indexOf(heading)),
  );
  const table = part.slice(0, part.search(/\n\s*\n/));
  return [...table.matchAll(/"([^"]+)"/g)].map(([, value]) => value);
};
try {
  const server = await start(home, 4378);
  const admin = server.client();
  await admin.post("/account/setup", { token: server.setup, password });
  await admin.signIn("admin@literalo.invalid", password);
  // Exactly what the skill says it needs.
  const kinds = ["Project", "Feature", "Ticket", "Discussion"];
  const made = await admin.post("/service-accounts", {
    name: "Importer",
    projects: "*",
    scopes: kinds.flatMap((x) => [x + ":read", x + ":write"]),
  });
  const { token } = await made.json();
  const client = new Client({ name: "import-test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(server.origin + "/mcp"), {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    }),
  );
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, name + ": " + result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const save = async (kind, parent, title, data, before) => {
    const record = {
      ...{ id: randomUUID(), kind, parent, title, revision: 0 },
      ...before,
      data,
    };
    const answer = await call("save_" + kind.toLowerCase(), {
      requestKey: randomUUID(),
      record,
    });
    assert.equal(answer.result, "saved", JSON.stringify(answer));
    return record.id;
  };
  assert.equal((await call("who_am_i")).projects, "*");

  // The first import, in the order of the skill.
  const project = await save("Project", null, "Tideline", {
    Description: "Shows tides for small harbours.",
  });
  const path = "specs/002-offline-maps.md";
  const criteria = "- [x] A region is chosen.\n- [ ] The download continues.";
  const feature = await save("Feature", project, "Offline maps", {
    Description: "Sailors use the map of a region at sea.",
    "Mentioned in": path,
    "Development status": "In progress",
  });
  await save("Feature", project, "Tide table", {
    "Mentioned in": "specs/001-tide-table.md",
  });
  const statuses = column("Status:");
  assert.equal(statuses.length, 10);
  for (const [i, Status] of statuses.entries())
    await save("Ticket", project, "Task " + i, {
      Status,
      Feature: feature,
      "Acceptance criteria": criteria,
      Plan: "- [ ] Write it",
      "Comprehensive description": `Begin here.\n\nSource: ${path}#tasks`,
    });
  const types = column("`Thread type`:");
  assert.equal(types.length, 6);
  const discussions = [];
  for (const type of types)
    discussions.push(
      await save("Discussion", project, "Question about " + type, {
        "Thread type": type,
        Description: `May we keep tiles?\n\nSource: ${path}#open-questions`,
      }),
    );
  const linked = await call("create_ticket", {
    ...{ id: randomUUID(), requestKey: randomUUID(), projectId: project },
    ...{ title: "Ask the provider", status: "In Study" },
    ...{ discussionId: discussions[0], data: { Feature: feature } },
  });
  assert.equal(linked.result, "saved");

  // Another session finds all of it again by the path.
  const features = await call("list_features", {
    projectId: project,
    filters: { "Mentioned in": path },
  });
  assert.deepEqual(
    features.items.map((x) => x.id),
    [feature],
  );
  const query = "Source: " + path;
  const find = (list) => call(list, { projectId: project, query, limit: 50 });
  assert.equal((await find("list_tickets")).items.length, statuses.length);
  assert.equal((await find("list_discussions")).items.length, types.length);

  // An update keeps what people added and refuses an old revision.
  const { item } = await call("get_ticket", {
    id: (await find("list_tickets")).items[0].id,
  });
  const { id, revision } = item;
  await save(
    ...["Ticket", project, item.title],
    { ...item.data, Assignee: "Ada" },
    { id, revision },
  );
  const late = await call("save_ticket", {
    requestKey: randomUUID(),
    record: { ...item, title: "Late" },
  });
  assert.equal(late.result, "conflict");
  assert.match(late.reason, /current revision/);
  const commit = "0123456789abcdef";
  const patched = await call("patch_feature", {
    ...{ requestKey: randomUUID(), id: feature },
    change: { data: { "Last change": commit }, note: "Built" },
  });
  assert.equal(patched.result, "saved");

  // The longest value that the skill promises.
  assert.match(
    readFileSync(
      "features/skills/templates/literalo-import-specs/SKILL.md",
      "utf8",
    ),
    /up to 12,000 characters/,
  );
  await save("Feature", project, "Long", { Description: "x".repeat(12_000) });
  await client.close();
  console.log("The import skill describes calls that work");
} finally {
  await endAll();
  rmSync(home, { recursive: true, force: true });
}
