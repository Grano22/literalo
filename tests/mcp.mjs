import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import {
  PROTOCOL_VERSION_META_KEY,
  CLIENT_CAPABILITIES_META_KEY,
  CLIENT_INFO_META_KEY,
} from "@modelcontextprotocol/server";

const dir = mkdtempSync(join(tmpdir(), "lit-mcp-"));
const origin = "http://localhost:4396";
const child = spawn("bun", ["server.ts"], {
  env: {
    ...process.env,
    LITERALO_HOME: dir,
    LITERALO_ADMIN_EMAIL: "admin@literalo.invalid",
    PORT: "4396",
    LITERALO_MAILPIT: "0",
    SMTP_HOST: "",
    GOOGLE_CLIENT_ID: "",
    OIDC_CLIENT_ID: "",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
try {
  const [data] = await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("Server exited");
    }),
  ]);
  const setup = new URL(data.toString().split("\n")[0].trim());
  const password = randomUUID();
  const post = (path, body, cookie) =>
    fetch(origin + path, {
      method: "POST",
      headers: {
        origin,
        "Content-Type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    });
  assert.equal(
    (await post("/account/setup", { token: setup.hash.slice(7), password }))
      .status,
    200,
  );
  const login = await post("/api/auth/sign-in/email", {
    email: "admin@literalo.invalid",
    password,
  });
  const cookie = login.headers
    .getSetCookie()
    .map((s) => s.split(";")[0])
    .join("; ");
  assert.equal(login.status, 200);
  const project = randomUUID(),
    other = randomUUID();
  for (const id of [project, other]) {
    const insert = await post(
      "/rpc/save",
      {
        json: {
          key: randomUUID(),
          item: {
            id,
            kind: "Project",
            parent: null,
            title: id,
            data: {},
            revision: 0,
          },
        },
      },
      cookie,
    );
    assert.equal((await insert.json()).json, "saved");
  }
  const issue = await post(
    "/service-accounts",
    {
      name: "MCP smoke",
      projects: [project],
      scopes: [
        "Project:read",
        "Ticket:read",
        "Ticket:write",
        "Feature:read",
        "Discussion:read",
        "Comment:read",
        "Asset:read",
      ],
    },
    cookie,
  );
  assert.equal(issue.status, 201);
  const { id, token } = await issue.json();
  const call = async (method, params = {}, bearer = token) => {
    const headers = {
      authorization: "Bearer " + bearer,
      "mcp-protocol-version": "2026-07-28",
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "mcp-method": method,
    };
    if (params.name) headers["mcp-name"] = params.name;
    const response = await fetch(origin + "/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params: {
          ...params,
          _meta: {
            [PROTOCOL_VERSION_META_KEY]: "2026-07-28",
            [CLIENT_CAPABILITIES_META_KEY]: {},
            [CLIENT_INFO_META_KEY]: { name: "smoke", version: "1" },
          },
        },
      }),
    });
    const output = await response.json();
    assert.equal(response.status, 200, JSON.stringify(output));
    assert.ok(output.result, JSON.stringify(output));
    return output.result;
  };
  assert.equal((await fetch(origin + "/mcp")).status, 401);
  await call("server/discover");
  const legacy = await fetch(origin + "/mcp", {
    method: "POST",
    headers: {
      authorization: "Bearer " + token,
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "mcp-protocol-version": "2025-11-25",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "legacy-smoke", version: "1" },
      },
    }),
  });
  assert.equal(legacy.status, 200);
  assert.match(await legacy.text(), /"protocolVersion":"2025-11-25"/);

  const tools = [];
  let cursor;
  do {
    const next = await call("tools/list", cursor ? { cursor } : {});
    assert.ok(next.tools.length);
    tools.push(...next.tools.map((x) => x.name));
    cursor = next.nextCursor;
  } while (cursor);
  assert.ok(tools.length > 8);
  assert.equal(new Set(tools).size, tools.length);
  for (const name of ["create_ticket", "get_board_objects"])
    assert.ok(tools.includes(name));
  assert.ok(!tools.includes("save_project"));
  const visible = (
    await call("tools/call", { name: "list_projects", arguments: {} })
  ).structuredContent.items;
  assert.deepEqual(
    visible.map((x) => x.id),
    [project],
  );
  assert.equal(
    (
      await call("tools/call", {
        name: "find_tool",
        arguments: { name: "create_ticket" },
      })
    ).structuredContent.items.length,
    1,
  );
  for (const [title, projectId, want] of [
    ["Zulu", project, "saved"],
    ["Alpha", project, "saved"],
    ["Blocked", other, "conflict"],
  ]) {
    const args = {
      id: randomUUID(),
      requestKey: randomUUID(),
      projectId,
      title,
    };
    const result = await call("tools/call", {
      name: "create_ticket",
      arguments: args,
    });
    assert.equal(result.structuredContent.result, want);
    if (want === "saved")
      assert.equal(
        (await call("tools/call", { name: "create_ticket", arguments: args }))
          .structuredContent.result,
        "saved",
      );
  }
  // Tickets name people and days, and wrong days come back with a reason.
  const dated = (data) =>
    call("tools/call", {
      name: "create_ticket",
      arguments: {
        id: randomUUID(),
        requestKey: randomUUID(),
        projectId: project,
        title: "Dated",
        status: "Review",
        data,
      },
    });
  const person = { Assignee: "Ada", Owner: "Platform team", Tags: "a, b" };
  assert.equal(
    (await dated({ ...person, From: "2027-05-12", To: "2027-06-03" }))
      .structuredContent.result,
    "saved",
  );
  const listing = async (cursor) =>
    (
      await call("tools/call", {
        name: "list_tickets",
        arguments: {
          projectId: project,
          status: "Draft",
          sort: "title",
          limit: 1,
          cursor,
        },
      })
    ).structuredContent;
  const first = await listing();
  assert.equal(first.items[0].title, "Alpha");
  assert.equal((await listing(first.nextCursor)).items[0].title, "Zulu");
  // Boards are read as text, page by page, and only in allowed projects.
  const box = { width: 100, height: 80, y: 0 };
  const pieces = [
    { ...box, id: 1, z: 1, type: "note", x: 0, fill: "#ffe08a", text: "Ship" },
    { ...box, id: 2, z: 2, type: "note", x: 300, fill: "#ffe08a", text: "Ask" },
    {
      ...{ id: 3, z: 3, type: "link", color: "#17302a", stroke: 2 },
      ...{ route: "straight", heads: [false, true], text: "first" },
      from: { x: 100, y: 40, piece: 1 },
      to: { x: 300, y: 40, piece: 2 },
    },
  ];
  const kept = JSON.stringify({ version: 2, pieces }).replaceAll('"', "&quot;");
  const draw = async (parent, svg) => {
    const item = {
      ...{ id: randomUUID(), kind: "Asset", parent, title: "Plan" },
      ...{ data: { Origin: "Illustration Designer" }, revision: 0 },
      file: {
        name: "plan.svg",
        type: "image/svg+xml",
        content: Buffer.from(svg).toString("base64"),
      },
    };
    const json = { key: randomUUID(), item };
    const saved = await post("/rpc/save", { json }, cookie);
    assert.equal((await saved.json()).json, "saved");
    return item.id;
  };
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">';
  const drawn = `${svg}<metadata id="literalo-drawing">${kept}</metadata></svg>`;
  const board = await draw(project, drawn);
  const read = async (id, rest) =>
    (
      await call("tools/call", {
        name: "get_board_objects",
        arguments: { id, ...rest },
      })
    ).structuredContent;
  const whole = await read(board);
  assert.deepEqual(whole.board.objects, { note: 2, link: 1 });
  assert.equal(
    whole.outline,
    "- 1. note “Ship”\n- 2. note “Ask”\n\n## Connections\n- 1. “Ship” → 2. “Ask”: first",
  );
  const part = await read(board, { format: "objects", limit: 2 });
  assert.deepEqual([part.items.length, part.total], [2, 3]);
  const rest = { format: "objects", limit: 2, cursor: part.nextCursor };
  assert.deepEqual((await read(board, rest)).items, [
    { id: 3, type: "link", from: 1, to: 2, text: "first" },
  ]);
  assert.equal((await read(await draw(other, drawn))).result, "conflict");
  assert.equal(
    (await read(await draw(project, svg + "</svg>"))).result,
    "conflict",
  );
  assert.equal((await read(board, { map: 1 })).result, "conflict");
  // People and agents react in their own name, and only where they may.
  const items = async () =>
    (await (await post("/rpc/list", {}, cookie)).json()).json.items;
  const reactions = async () =>
    (await items()).find((x) => x.id === board).reactions;
  const asPerson = (change, key = randomUUID()) =>
    post("/rpc/react", { json: { key, id: board, change } }, cookie).then((x) =>
      x.json(),
    );
  const like = { objects: [1, 2], emoji: "👍", on: true };
  const again = randomUUID();
  assert.equal((await asPerson(like, again)).json, "saved");
  assert.equal((await asPerson(like, again)).json, "saved");
  assert.equal((await asPerson(like)).json, "saved");
  assert.equal((await reactions()).length, 2);
  assert.ok((await asPerson({ ...like, emoji: "👍👍" })).json.code);
  const react = async (rest, tool = call) =>
    tool("tools/call", {
      name: "react_to_board_objects",
      arguments: { requestKey: randomUUID(), id: board, ...rest },
    });
  const refused = await react({ objects: [1], emoji: "👍" });
  assert.match(refused.content[0].text, /no write permission for Asset/);
  const writer = await (
    await post(
      "/service-accounts",
      {
        ...{ name: "Critic", projects: [project] },
        scopes: ["Asset:read", "Asset:write"],
      },
      cookie,
    )
  ).json();
  const asWriter = (method, params) => call(method, params, writer.token);
  const answer = async (rest) =>
    (await react(rest, asWriter)).structuredContent?.result;
  assert.equal(await answer({ objects: [1], emoji: "👍" }), "saved");
  assert.equal(await answer({ objects: [1, 9], emoji: "👍" }), "conflict");
  assert.equal(
    (await react({ objects: [1], emoji: "ok" }, asWriter)).isError,
    true,
  );
  assert.match(
    (await read(board)).outline,
    /1\. note “Ship” 👍 2 \([^)]+, Critic\)\n/,
  );
  // Taking back removes only the own one.
  assert.equal(await answer({ objects: [1], emoji: "👍", on: false }), "saved");
  assert.deepEqual(
    (await reactions()).map((x) => x.object),
    [1, 2],
  );
  // Saving the record neither loses reactions nor brings in others.
  const record = (await items()).find((x) => x.id === board);
  const forged = [{ object: 1, emoji: "👎", by: { id: "x", name: "Someone" } }];
  const changed = { ...record, title: "Plan B", reactions: forged };
  const renamed = await post(
    "/rpc/save",
    { json: { key: randomUUID(), item: changed } },
    cookie,
  );
  assert.equal((await renamed.json()).json, "saved");
  assert.deepEqual(await reactions(), record.reactions);
  const listed = await call("tools/call", {
    name: "list_assets",
    arguments: { filters: { Origin: "Illustration Designer" } },
  });
  assert.equal(listed.structuredContent.items.length, 2);
  assert.equal(
    (await post("/service-accounts", { revoke: id }, cookie)).status,
    200,
  );
  assert.equal(
    (
      await fetch(origin + "/mcp", {
        headers: { authorization: "Bearer " + token },
      })
    ).status,
    401,
  );
  console.log(
    "MCP discovery, scoped tools, writes, boards, pagination and revocation passed",
  );
} finally {
  const done = once(child, "exit");
  if (child.exitCode === null && child.signalCode === null) {
    child.kill();
    await done;
  }
  rmSync(dir, { recursive: true, force: true });
}
