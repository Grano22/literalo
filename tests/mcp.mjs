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
      ],
    },
    cookie,
  );
  assert.equal(issue.status, 201);
  const { id, token } = await issue.json();
  const call = async (method, params = {}) => {
    const headers = {
      authorization: "Bearer " + token,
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

  const tools = await call("tools/list");
  assert.ok(tools.nextCursor);
  const more = await call("tools/list", { cursor: tools.nextCursor });
  assert.ok(
    [...tools.tools, ...more.tools].some((x) => x.name === "create_ticket"),
  );
  assert.ok(
    more.tools.length &&
      !more.tools.some((x) =>
        tools.tools.some((first) => first.name === x.name),
      ),
  );
  assert.ok(
    ![...tools.tools, ...more.tools].some((x) => x.name === "save_project"),
  );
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
    "MCP discovery, scoped tools, writes, pagination and revocation passed",
  );
} finally {
  const done = once(child, "exit");
  if (child.exitCode === null && child.signalCode === null) {
    child.kill();
    await done;
  }
  rmSync(dir, { recursive: true, force: true });
}
