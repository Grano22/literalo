import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { chromium } from "playwright-core";
// prettier-ignore
import { addMember, end, endAll, project, start } from "./server.mjs";

const home = mkdtempSync(join(tmpdir(), "lit-agents-"));
const password = randomUUID();
const admin = "admin@literalo.invalid";
const member = "member@literalo.test";
const browser = await chromium.launch({ channel: "chrome" });
const shot = (page, name) =>
  process.env.SMOKE_SHOTS &&
  page.screenshot({
    path: join(process.env.SMOKE_SHOTS, name + ".png"),
    fullPage: true,
  });

/** What a harness keeps between sessions, and nothing else. */
function harness(name, callback) {
  const kept = {};
  return {
    kept,
    asked: undefined,
    get redirectUrl() {
      return callback;
    },
    get clientMetadata() {
      return {
        client_name: name,
        redirect_uris: [callback],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      };
    },
    clientInformation: () => kept.client,
    saveClientInformation: (value) => void (kept.client = value),
    tokens: () => kept.tokens,
    saveTokens: (value) => void (kept.tokens = value),
    saveCodeVerifier: (value) => void (kept.verifier = value),
    codeVerifier: () => kept.verifier,
    invalidateCredentials: () => void delete kept.tokens,
    redirectToAuthorization(url) {
      this.asked = String(url);
    },
  };
}
async function connect(origin, options) {
  const transport = new StreamableHTTPClientTransport(
    new URL(options.path ?? "/mcp", origin),
    options,
  );
  const client = new Client({ name: "test-harness", version: "1.0.0" });
  try {
    await client.connect(transport);
    return { client, transport };
  } catch (error) {
    return { error, transport };
  }
}
const toolNames = async ({ client, error }) => {
  if (error) throw error;
  return (await client.listTools()).tools.map(({ name }) => name).sort();
};
const tool = async ({ client, error }, name, args = {}) => {
  if (error) throw error;
  return (await client.callTool({ name, arguments: args })).structuredContent;
};
const save = (connection, record) =>
  connection.client.callTool({
    name: "save_project",
    arguments: { requestKey: randomUUID(), record },
  });

try {
  let server = await start(home, 4379);
  const { origin } = server;
  const boss = server.client();
  await boss.post("/account/setup", { token: server.setup, password });
  const memberId = addMember(home, member);
  assert.equal(await boss.signIn(admin, password), 200);
  const person = server.client();
  assert.equal(await person.signIn(member, password), 200);
  const list = async (client = boss) =>
    (await (await client.call("/service-accounts")).json()).accounts;
  const access = { projects: "*", days: 7 };

  // Off by default, and only the administrator turns it on.
  const callbackServer = createServer((_, response) => response.end("done"));
  callbackServer.listen(0, "127.0.0.1");
  await once(callbackServer, "listening");
  const callback = `http://localhost:${callbackServer.address().port}/callback`;
  const early = harness("Early agent", callback);
  assert.ok((await connect(origin, { authProvider: early })).error);
  assert.equal(early.asked, undefined);
  const settings = {
    settings: {
      enabled: true,
      scopes: ["Project:read", "Project:write", "Ticket:read"],
      all: true,
      days: 30,
    },
  };
  assert.equal((await person.post("/self-registration", settings)).status, 403);
  const createToken = (client, extra = {}) =>
    client.post("/self-registration", {
      name: "Nightly",
      ...access,
      scopes: ["Project:read", "Project:write"],
      valid: 7,
      capacity: 2,
      ...extra,
    });
  assert.equal((await createToken(boss)).status, 403);
  assert.equal((await boss.post("/self-registration", settings)).status, 200);
  console.log("Self-registration is off until the administrator allows it");

  // A person approves in the browser. The harness then stays signed in.
  const agent = harness("Demo Harness", callback);
  const first = await connect(origin, { authProvider: agent });
  assert.ok(first.error && agent.asked, String(first.error));
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", console.error);
  const signIn = async () => {
    await page.getByText("Sign in to answer the agent.").waitFor();
    await page.getByLabel("Email *", { exact: true }).fill(admin);
    await page.getByLabel("Password *", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  };
  await page.goto(agent.asked);
  await signIn();
  await page.getByRole("heading", { name: "Let this agent in?" }).waitFor();
  await page.getByText(/The agent Demo Harness wants to work/).waitFor();
  await page.getByLabel("Ticket Read", { exact: true }).uncheck();
  await shot(page, "agent-approval");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.waitForURL(callback + "?*");
  await first.transport.finishAuth(new URL(page.url()).searchParams);
  const signed = await connect(origin, { authProvider: agent });
  assert.deepEqual(await toolNames(signed), [
    "find_tool",
    "get_project",
    "list_projects",
    "resume_account",
    "save_project",
    "who_am_i",
  ]);
  const { account: demoId } = await tool(signed, "who_am_i");
  assert.match(signed.client.getInstructions(), new RegExp(demoId));
  const made = project("Made by an agent");
  await save(signed, made);
  await end(server);
  server = await start(home, 4379);
  // Signing out of the browser does not sign out the agent.
  await page.goto(origin);
  await page.evaluate(() =>
    fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
  );
  agent.kept.tokens.access_token = "outdated";
  agent.asked = undefined;
  const later = await connect(origin, { authProvider: agent });
  assert.equal((await tool(later, "who_am_i")).account, demoId);
  assert.equal(agent.asked, undefined, "no question in a later session");
  assert.equal(
    (await boss.items()).find(({ id }) => id === made.id).createdBy.name,
    "Demo Harness",
  );
  const [demo] = await list();
  assert.ok(demo.agent && demo.seen && demo.name === "Demo Harness");
  await boss.post("/service-accounts", { revoke: demo.id });
  assert.ok((await connect(origin, { authProvider: agent })).error);
  assert.ok(agent.asked, "a revoked agent has to ask again");
  await page.goto(agent.asked);
  await signIn();
  await page.getByRole("heading", { name: "Let this agent in?" }).waitFor();
  await page.getByRole("button", { name: "Refuse", exact: true }).click();
  await page.waitForURL(callback + "?*error=access_denied*");
  assert.equal((await list())[0].expires, 0, "refusing grants nothing");
  const approve = async (provider, choose) => {
    const { transport } = await connect(origin, { authProvider: provider });
    await page.goto(provider.asked);
    const account = page.getByRole("combobox", { name: "Account" });
    await account.waitFor();
    if (choose) await account.selectOption(choose);
    await page.getByText(/continues as Demo Harness/).waitFor();
    await shot(page, "agent-continues");
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await page.waitForURL(callback + "?code=*");
    await transport.finishAuth(new URL(page.url()).searchParams);
    return connect(origin, { authProvider: provider });
  };
  // The same harness, then one that lost everything it kept.
  const back = await approve(agent);
  assert.equal((await tool(back, "who_am_i")).account, demoId);
  const lost = harness("Reinstalled", callback);
  const moved = await approve(lost, demoId);
  assert.equal((await tool(moved, "who_am_i")).account, demoId);
  assert.ok((await connect(origin, { authProvider: agent })).error);
  await save(moved, { ...made, title: "Made by an agent", revision: 1 });
  const record = (await boss.items()).find(({ id }) => id === made.id);
  assert.equal(record.createdBy.id, demoId);
  assert.equal(record.changedBy.id, demoId);
  assert.equal((await list()).length, 1, "still one account");
  console.log("Approved agents are remembered and can return to their account");

  // Tokens register unattended agents under their address name.
  const issued = await (await createToken(boss)).json();
  const headers = { Authorization: "Bearer " + issued.token };
  const join_ = (name, extra = {}) =>
    connect(origin, {
      path: "/mcp?agent=" + name,
      requestInit: { headers: { ...headers, ...extra } },
    });
  assert.equal((await toolNames(await join_("alpha"))).length, 6);
  assert.equal((await toolNames(await join_("alpha"))).length, 6);
  assert.equal((await toolNames(await join_("beta"))).length, 6);
  assert.ok((await join_("gamma")).error, "the token is full");
  const agents = (await list()).filter((x) => x.expires > 0 && x.id !== demoId);
  assert.deepEqual(agents.map((x) => x.name).sort(), ["alpha", "beta"]);
  assert.ok(!JSON.stringify(await list()).includes(issued.token));
  const alpha = agents.find((x) => x.name === "alpha");
  await boss.post("/service-accounts", { revoke: alpha.id });
  assert.ok((await join_("alpha")).error, "revoked agents stay out");
  await boss.post("/self-registration", {
    settings: { ...settings.settings, enabled: false },
  });
  assert.equal(
    (await toolNames(await join_("beta"))).length,
    6,
    "existing agents keep working when registration is off",
  );
  await boss.post("/self-registration", settings);
  await boss.post("/self-registration", { revoke: issued.id });
  assert.ok((await join_("beta")).error, "revoking a token stops its agents");
  assert.equal((await list()).length, 3, "accounts stay as authors");
  const old = await (await createToken(boss)).json();
  const db = new DatabaseSync(join(home, "service-accounts.sqlite"));
  db.exec("PRAGMA busy_timeout=5000; UPDATE registration_tokens SET expires=1");
  db.close();
  headers.Authorization = "Bearer " + old.token;
  assert.ok((await join_("late")).error, "expired tokens register nobody");
  console.log("Tokens register, limit and revoke unattended agents");

  // An agent finds its account with what it noted, in any harness or session.
  const shared = await (await createToken(boss, { capacity: 3 })).json();
  headers.Authorization = "Bearer " + shared.token;
  const id = async (connection) =>
    (await tool(await connection, "who_am_i")).account;
  const resume = async (connection, account) =>
    (await tool(await connection, "resume_account", { account })).result;
  const noted = await id(join_("first"));
  assert.notEqual(await id(join_("second")), noted);
  assert.equal(await resume(join_("second"), noted), "resumed");
  assert.equal(await id(join_("second")), noted);
  assert.equal(await id(join_("first")), noted, "both harnesses keep working");
  const session = { "X-Literalo-Session": randomUUID() };
  const third = await id(join_("one-name", session));
  assert.equal(await id(join_("other-name", session)), third);
  assert.notEqual(third, noted);
  const wider = await (
    await boss.post("/service-accounts", {
      name: "Wider",
      ...access,
      scopes: ["Project:read", "Project:write", "Ticket:write"],
    })
  ).json();
  const foreign = await (
    await person.post("/service-accounts", {
      name: "Foreign",
      ...access,
      scopes: ["Project:read"],
    })
  ).json();
  for (const other of [wider.id, foreign.id, randomUUID()])
    assert.equal(await resume(join_("one-name", session), other), "refused");
  await boss.post("/service-accounts", { revoke: noted });
  for (const name of ["first", "second"])
    assert.ok((await join_(name)).error, "revoking reaches every sign-in");
  // A person can hand the same account a new token.
  assert.equal(
    (await person.post("/service-accounts", { renew: noted })).status,
    404,
  );
  const renewed = await (
    await boss.post("/service-accounts", { renew: noted })
  ).json();
  const again = await connect(origin, {
    requestInit: { headers: { Authorization: "Bearer " + renewed.token } },
  });
  assert.equal(await id(again), noted);
  assert.ok((await join_("first")).error, "the old sign-in stays out");
  for (const { id } of (await list(person)).concat({ id: wider.id }))
    for (const owner of [boss, person])
      await owner.post("/service-accounts", { revoke: id });
  console.log("Noted account IDs, sessions and new tokens lead back");

  // Agents learn what to correct without a manual or skill.
  const guide = await (
    await boss.post("/service-accounts", {
      name: "Guide",
      ...access,
      scopes: ["Project", "Ticket", "Discussion", "Comment"].map(
        (kind) => kind + ":write",
      ),
    })
  ).json();
  const helped = await connect(origin, {
    requestInit: { headers: { Authorization: "Bearer " + guide.token } },
  });
  const attempt = async (kind, parent, data = {}, revision = 0) => {
    const { content } = await helped.client.callTool({
      name: "save_" + kind.toLowerCase(),
      arguments: {
        requestKey: randomUUID(),
        // prettier-ignore
        record: { id: randomUUID(), kind, parent, title: "Try", data, revision },
      },
    });
    return content[0].text;
  };
  for (const [reply, expected] of [
    [await attempt("Ticket", made.id), /Status is required. Use Draft, /],
    [await attempt("Ticket", made.id, { Status: "Todo" }), /one of Draft, /],
    [
      await attempt("Discussion", made.id, { Notes: "" }),
      /Use Thread type, Description/,
    ],
    [await attempt("Comment", made.id), /the ID of its discussion/],
    [await attempt("Project", null, {}, 3), /Use revision 0/],
    [await attempt("Ticket", made.id, { Status: "Draft" }), /"saved"/],
  ])
    assert.match(reply, expected);
  const reply = async (name, args = {}) => {
    const result = await helped.client.callTool({ name, arguments: args });
    return result.content[0].text;
  };
  const ticket = {
    id: randomUUID(),
    requestKey: randomUUID(),
    projectId: made.id,
    title: "Try",
  };
  for (const [text, expected] of [
    [await reply("list_tickets"), /no read permission for Ticket/],
    [await reply("save_feature"), /no write permission for Feature/],
    [await reply("delete_everything"), /Available: who_am_i, /],
    [await reply("find_tool", { name: "x", cursor: "1" }), /nextCursor/],
    [await reply("create_ticket", { title: "Try" }), /at projectId/],
    [
      await reply("create_ticket", { ...ticket, data: { Mood: "good" } }),
      /Unknown field\. Use Status/,
    ],
    [await reply("create_ticket", ticket), /"saved"/],
    [
      await reply("create_ticket", { ...ticket, requestKey: randomUUID() }),
      /Use save_ticket to change it/,
    ],
  ])
    assert.match(text, expected);
  await boss.post("/service-accounts", { revoke: guide.id });
  console.log("Tools explain what an agent has to correct");

  // Members manage only what is theirs.
  headers.Authorization = "Bearer ";
  const own = await (await createToken(person)).json();
  headers.Authorization = "Bearer " + own.token;
  const helper = await join_("helper");
  await save(helper, project("Member project"));
  assert.deepEqual(
    (await person.items()).map(({ title }) => title),
    ["Member project"],
  );
  const mine = (await list(person)).filter((x) => x.expires > 0);
  assert.deepEqual(
    mine.map(({ name }) => name),
    ["helper"],
  );
  const service = await (
    await boss.post("/service-accounts", {
      name: "Reporter",
      ...access,
      scopes: ["Project:read"],
    })
  ).json();
  const people = await (await person.call("/people")).json();
  assert.deepEqual(
    people.map(({ email }) => email),
    [member],
  );
  for (const [path, body, status] of [
    ["/impersonate", { user: memberId }, 403],
    ["/mcp-test", { account: service.id }, 404],
    ["/mcp-test", { user: memberId }, 400],
  ])
    assert.equal((await person.post(path, body)).status, status, path);
  await person.post("/service-accounts", { revoke: service.id });
  await person.post("/self-registration", { revoke: old.id });
  assert.ok((await list()).some((x) => x.id === service.id && x.expires > 0));
  for (const path of ["/people", "/service-accounts", "/self-registration"])
    assert.equal((await server.client().call(path)).status, 401);
  console.log("Members reach only their own accounts");

  // The administrator acts as a member, without touching their sign-in.
  await page.goto(origin);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByText("helper", { exact: true }).waitFor();
  assert.equal(
    await page.getByRole("img", { name: "User account" }).count(),
    2,
  );
  for (const name of ["Administrator", "Member"])
    assert.equal(
      await page.getByRole("button", { name: "Test MCP as " + name }).count(),
      0,
      "people do not use MCP",
    );
  assert.equal(
    (await boss.post("/mcp-test", { user: demo.owner })).status,
    400,
  );
  await shot(page, "accounts");
  await page
    .getByRole("button", { name: "Test MCP as Reporter", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Tool" })
    .selectOption("list_projects");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page
    .locator(".mcp-result")
    .filter({ hasText: "Made by an agent" })
    .waitFor();
  assert.equal(
    await page.getByRole("option", { name: "save_project" }).count(),
    0,
  );
  await shot(page, "mcp-test");
  await page
    .getByRole("button", { name: "Act as Member", exact: true })
    .click();
  await page.getByText("You are acting as Member.").waitFor();
  await page.getByText("Member project").first().waitFor();
  assert.equal(await page.getByText("Made by an agent").count(), 0);
  await shot(page, "acting");
  const inside = (path, body) =>
    page.evaluate(
      async ([path, body]) =>
        (
          await fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        ).status,
      [path, body],
    );
  for (const path of [
    "/service-accounts",
    "/self-registration",
    "/impersonate",
    "/api/auth/change-password",
    "/api/auth/oauth2/consent",
    "/account/avatar",
  ])
    assert.equal(
      await inside(path, {
        name: "x",
        ...access,
        scopes: ["Project:read"],
        user: "nobody",
      }),
      path === "/impersonate" ? 404 : 403,
      path,
    );
  assert.equal(
    await inside("/rpc/save", {
      json: { key: randomUUID(), item: project("Helped") },
    }),
    200,
  );
  assert.equal(
    (await person.items()).find(({ title }) => title === "Helped").createdBy
      .name,
    "Administrator",
  );
  await page.getByRole("button", { name: "Back to my account" }).click();
  await page.getByText("Made by an agent").first().waitFor();
  assert.equal(await page.getByText("You are acting as").count(), 0);
  console.log("Acting as a member is visible, limited and reversible");

  // Agents record what changed and connect tickets with features.
  const shipped = await (
    await boss.post("/service-accounts", {
      name: "Shipper",
      ...access,
      scopes: ["Feature:read", "Feature:write", "Ticket:read", "Ticket:write"],
    })
  ).json();
  const shipper = await connect(origin, {
    requestInit: { headers: { Authorization: "Bearer " + shipped.token } },
  });
  const use = async (name, args) =>
    (await shipper.client.callTool({ name, arguments: args })).content[0].text;
  const home1 = project("Shop");
  assert.equal(await boss.save(home1), "saved");
  const cart = {
    ...project("Cart"),
    kind: "Feature",
    parent: home1.id,
    data: { Version: "1.0.0" },
  };
  await use("save_feature", { requestKey: randomUUID(), record: cart });
  const patch = (change, requestKey = randomUUID()) =>
    use("patch_feature", { requestKey, id: cart.id, change });
  assert.match(await patch({}), /Pass the changed fields/);
  assert.match(
    await patch({ data: { "Last change": "main" } }),
    /git commit hash/,
  );
  assert.match(await patch({ data: { Version: "1.0.0" } }), /Nothing is new/);
  const sameKey = randomUUID();
  for (let i = 0; i < 2; i++)
    assert.match(
      await patch(
        {
          data: { Version: "2.0.0", "Last change": "abcdef1" },
          note: "Guests can buy",
        },
        sameKey,
      ),
      /"saved"/,
    );
  const { item: known } = JSON.parse(await use("get_feature", { id: cart.id }));
  assert.equal(known.history.length, 2, "a repeated call adds one point");
  assert.equal(known.history[1].by.name, "Shipper");
  assert.equal(known.history[1].commit, "abcdef1");
  const listed = JSON.parse(await use("list_features", {})).items.find(
    ({ id }) => id === cart.id,
  );
  assert.equal(listed.recordedChanges, 2);
  assert.equal(listed.history, undefined);
  const attach = (feature) =>
    use("create_ticket", {
      id: randomUUID(),
      requestKey: randomUUID(),
      projectId: home1.id,
      title: "Guest checkout",
      data: { Feature: feature },
    });
  assert.match(await attach("Cart"), /ID of a feature in the same project/);
  assert.match(await attach(randomUUID()), /Feature belong to the same/);
  const answer = await attach(cart.id);
  assert.match(answer, /"saved"/);
  const remark = {
    ...project("Shipped to everyone"),
    kind: "Comment",
    parent: JSON.parse(answer).id,
  };
  assert.equal(await boss.save(remark), "saved");
  assert.equal(
    await boss.save({ ...remark, id: randomUUID(), parent: cart.id }),
    "conflict",
    "features have no comments",
  );
  assert.match(
    await use("save_comment", { requestKey: randomUUID(), record: remark }),
    /no write permission for Comment/,
  );
  const thread = (type) => ({
    ...project("Postgres 19"),
    kind: "Discussion",
    parent: home1.id,
    data: { "Thread type": type },
  });
  const scout = await (
    await boss.post("/service-accounts", {
      name: "Scout",
      ...access,
      scopes: ["Discussion:read", "Discussion:write"],
    })
  ).json();
  const researcher = await connect(origin, {
    requestInit: { headers: { Authorization: "Bearer " + scout.token } },
  });
  const ask = async (name, args) =>
    (await researcher.client.callTool({ name, arguments: args })).content[0]
      .text;
  const startThread = (type) =>
    ask("save_discussion", { requestKey: randomUUID(), record: thread(type) });
  assert.match(
    await startThread("Migration"),
    /Use one of General, Feature proposal/,
  );
  assert.match(await startThread("Migration consideration"), /"saved"/);
  const found = JSON.parse(
    await ask("list_discussions", { filters: { "Thread type": "migration" } }),
  );
  assert.equal(found.items.length, 1);
  const curator = await (
    await boss.post("/service-accounts", {
      name: "Curator",
      ...access,
      scopes: ["Asset:read", "Asset:write"],
    })
  ).json();
  const library = await connect(origin, {
    requestInit: { headers: { Authorization: "Bearer " + curator.token } },
  });
  const useAsset = async (name, args) =>
    (await library.client.callTool({ name, arguments: args })).content[0].text;
  const picture = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>");
  const asset = {
    ...project("Compass icon"),
    kind: "Asset",
    parent: home1.id,
    data: { License: "MIT" },
    file: {
      name: "compass.svg",
      type: "image/svg+xml",
      content: picture.toString("base64"),
    },
  };
  const saveAsset = (record) =>
    useAsset("save_asset", { requestKey: randomUUID(), record });
  assert.match(
    await saveAsset({ ...asset, file: undefined }),
    /Assets need a file/,
  );
  assert.match(await saveAsset(asset), /"saved"/);
  const getAsset = async (includeFiles) =>
    JSON.parse(await useAsset("get_asset", { id: asset.id, includeFiles }))
      .item;
  assert.match(
    await saveAsset({
      ...asset,
      id: randomUUID(),
      data: { "Diagram type": "C5" },
    }),
    /Use one of High-level design/,
  );
  const stored = await getAsset(false);
  assert.equal(stored.file.content, "");
  assert.match(
    await saveAsset({ ...stored, attachments: undefined, title: "Compass" }),
    /"saved"/,
  );
  assert.match(
    await saveAsset({
      ...stored,
      attachments: undefined,
      revision: 2,
      file: { ...stored.file, blob: "0".repeat(64) },
    }),
    /"conflict"/,
    "content that was never sent is refused",
  );
  assert.deepEqual(
    Buffer.from((await getAsset(true)).file.content, "base64"),
    picture,
    "details change without sending the file again",
  );
  console.log(
    "Agents record changes, connect tickets, start threads and keep assets",
  );

  // Deleting needs the exact name, and for agents its own permission.
  const doomed = project("Doomed");
  const inner = (kind, parent, data = {}) => ({
    ...project("Inside " + kind),
    kind,
    parent,
    data,
  });
  const talk = inner("Discussion", doomed.id);
  for (const item of [
    doomed,
    inner("Ticket", doomed.id, { Status: "Draft" }),
    talk,
    inner("Comment", talk.id),
  ])
    assert.equal(await boss.save(item), "saved");
  const removal = async (name, extra = []) => {
    const { id, token } = await (
      await boss.post("/service-accounts", {
        name: "Cleaner",
        ...access,
        scopes: ["Project:read", "Project:write", ...extra],
      })
    ).json();
    const connection = await connect(origin, {
      requestInit: { headers: { Authorization: "Bearer " + token } },
    });
    const result = await connection.client.callTool({
      name: "delete_project",
      arguments: { requestKey: randomUUID(), id: doomed.id, name },
    });
    return { id, connection, text: result.content[0].text };
  };
  const writer = await removal("Doomed");
  assert.match(writer.text, /no delete permission for Project/);
  await save(writer.connection, {
    ...doomed,
    revision: 1,
    title: "Doomed",
    deleted: true,
  });
  const has = async (title) =>
    (await boss.items()).some((item) => item.title === title);
  assert.ok(await has("Doomed"), "saving cannot delete");
  assert.match(
    (await removal("doomed", ["Project:delete"])).text,
    /name does not match/,
  );
  assert.ok(await has("Doomed"));
  assert.match((await removal("Doomed", ["Project:delete"])).text, /"deleted"/);
  assert.deepEqual(
    (await boss.items()).filter(({ title }) => /Doomed|Inside/.test(title)),
    [],
  );
  assert.equal(
    await boss.save(inner("Ticket", doomed.id, { Status: "Draft" })),
    "conflict",
    "nothing can be added to a deleted project",
  );
  const kept = JSON.stringify(
    new DatabaseSync(join(home, "workspaces.sqlite"), { readOnly: true })
      .prepare("SELECT body FROM items WHERE body LIKE '%deleted%'")
      .all(),
  );
  assert.ok(kept.includes("Cleaner") && !/Doomed|Inside/.test(kept));
  assert.equal(await boss.save(project("Old idea")), "saved");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Old idea →" }).click();
  await page.getByRole("button", { name: "Delete project…" }).click();
  const forever = page.getByRole("button", { name: "Delete forever" });
  await page.getByLabel("Type Old idea to confirm").fill("Old ide");
  assert.ok(await forever.isDisabled());
  await page.getByLabel("Type Old idea to confirm").fill("Old idea");
  await shot(page, "delete-project");
  await forever.click();
  await page.getByText("Deleted Old idea.").waitFor();
  assert.ok(!(await has("Old idea")));
  console.log("Projects are deleted only with their name and permission");

  // The administrator creates accounts for people.
  assert.equal(
    (await person.post("/people", { name: "X", email: "x@literalo.test" }))
      .status,
    403,
  );
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "New account", exact: true }).click();
  const invitation = page.locator("lit-accounts form");
  await invitation.getByLabel("Name", { exact: true }).fill("Ada");
  await invitation
    .getByLabel("Email", { exact: true })
    .fill("Ada@literalo.test");
  await page.getByRole("button", { name: "Create account" }).click();
  const link = await page.getByLabel(/Send this link/).inputValue();
  await page.getByText("Has not chosen a password yet").waitFor();
  await page.getByLabel(/Send this link/).evaluate((input) => {
    input.value = "hidden";
  });
  await shot(page, "new-account");
  assert.equal(
    (await boss.post("/people", { name: "Ada", email: "ada@literalo.test" }))
      .status,
    409,
  );
  const ada = await (await browser.newContext()).newPage();
  ada.setDefaultTimeout(5000);
  await ada.goto(link);
  await ada.getByText("Choose a password to finish your account.").waitFor();
  const choice = randomUUID();
  await ada.locator("input[type=password]").first().fill(choice);
  await ada.locator("form button.primary, form button[type=submit]").click();
  let entered = 0;
  for (let i = 0; i < 40 && entered !== 200; i++) {
    entered = await server.client().signIn("ada@literalo.test", choice);
    if (entered !== 200) await ada.waitForTimeout(100);
  }
  assert.equal(entered, 200, "the person signs in with the chosen password");
  const token = link.split("#invite=")[1];
  const reused = await boss.post("/api/auth/reset-password", {
    token,
    newPassword: randomUUID(),
  });
  assert.equal(reused.status, 400, "the link works once");
  const adaId = (await (await boss.call("/people")).json()).find(
    ({ email }) => email === "ada@literalo.test",
  );
  assert.equal(adaId.invited, false);
  assert.equal(
    (await boss.post("/people", { renew: adaId.id })).status,
    404,
    "links never replace a chosen password",
  );
  assert.equal(
    (await boss.post("/impersonate", { user: adaId.id })).status,
    200,
  );
  assert.equal(
    (await boss.post("/people", { name: "Y", email: "y@literalo.test" }))
      .status,
    403,
    "nobody is added while acting as someone",
  );
  await boss.call("/impersonate", { method: "DELETE" });
  console.log("New people choose their own password");

  // The settings tab.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Self-registration" }).click();
  await page.getByRole("button", { name: "New token", exact: true }).click();
  const form = page.locator("lit-self-registration form").last();
  await form.getByLabel("Name", { exact: true }).fill("Codex agents");
  await page.getByRole("button", { name: "Create token", exact: true }).click();
  const snippet = page.locator("lit-self-registration .mcp-result");
  await snippet.filter({ hasText: "agent=claude-code" }).waitFor();
  const command = await snippet.innerText();
  await page.getByRole("combobox", { name: "Harness" }).selectOption("codex");
  await snippet.filter({ hasText: "[mcp_servers.literalo]" }).waitFor();
  await snippet.evaluate((element) => {
    element.textContent = element.textContent.replace(/reg_[\w-]+/, "reg_…");
  });
  await shot(page, "self-registration");
  await page.setViewportSize({ width: 375, height: 700 });
  for (const tab of ["Accounts", "Self-registration"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      tab + " fits a phone",
    );
  }
  await shot(page, "agents-phone");
  console.log("Tokens come with a ready configuration");

  // The real Claude Code, with its own empty configuration.
  const run = promisify(execFile);
  const env = {
    ...process.env,
    HOME: home,
    CLAUDE_CONFIG_DIR: join(home, "claude"),
  };
  if (await run("claude", ["--version"], { env }).catch(() => null)) {
    await run(
      "sh",
      ["-c", command.replace("mcp add", "mcp add --scope user")],
      {
        env,
        cwd: home,
      },
    );
    const { stdout } = await run("claude", ["mcp", "list"], { env, cwd: home });
    assert.match(stdout, /literalo.*Connected/);
    assert.ok((await list()).some(({ name }) => name === "claude-code"));
    console.log("Claude Code registers itself with the shown command");
  } else console.log("Skipped Claude Code, it is not installed");
  callbackServer.close();
} finally {
  await browser.close();
  await endAll();
  rmSync(home, { recursive: true, force: true });
}
process.exit();
