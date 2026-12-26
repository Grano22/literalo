import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const dir = mkdtempSync(join(tmpdir(), "lit-account-sync-"));
const namespace = "accounts-" + randomUUID();
const accountsKey = randomBytes(32).toString("base64url");
const adminEmail = "admin@literalo.invalid";
const memberEmail = randomUUID() + "@literalo.test";
const database = "postgres://literalo:literalo-dev@127.0.0.1:5544/literalo";
const children = [];

const postgres = (query) =>
  execFileSync(
    "docker",
    // prettier-ignore
    ["compose", "--profile", "sync", "exec", "-T", "sync-db", "psql", "-U", "literalo", "-d", "literalo", "-Atc", query],
    { encoding: "utf8" },
  ).trim();
async function stop(server) {
  const { child } = server;
  if (child.exitCode === null && child.signalCode === null) {
    const done = once(child, "exit");
    child.kill();
    await done;
  }
}
async function until(check, what) {
  for (let i = 0; i < 60; i++) {
    const value = await check();
    if (value) return value;
    await delay(200);
  }
  throw Error("Timed out waiting for " + what);
}
async function start(
  name,
  port,
  target = { database, namespace, accountsKey },
) {
  const origin = "http://localhost:" + port;
  const child = spawn("bun", ["server.ts"], {
    env: {
      ...process.env,
      LITERALO_HOME: join(dir, name),
      PORT: String(port),
      LITERALO_ADMIN_EMAIL: name + "-" + adminEmail,
      LITERALO_MAILPIT: "0",
      SMTP_HOST: "",
      GOOGLE_CLIENT_ID: "",
      OIDC_CLIENT_ID: "",
      LITERALO_SYNC_FILE: "",
      LITERALO_SYNC: target ? JSON.stringify({ global: target }) : "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push({ child });
  let output = "";
  let errors = "";
  child.stdout.on("data", (data) => (output += data));
  child.stderr.on("data", (data) => (errors += data));
  await until(
    () => output.includes("MCP server") || child.exitCode !== null,
    name + " to start",
  );
  const launch = output.split("\n").find((line) => line.startsWith(origin));
  const accounts = () => new DatabaseSync(join(dir, name, "accounts.sqlite"));
  const client = () => {
    let cookie = "";
    const call = (path, init = {}) =>
      fetch(origin + path, {
        ...init,
        headers: { origin, cookie, ...init.headers },
      });
    const post = (path, body) =>
      call(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    return {
      call,
      post,
      json: async (path) => (await call(path)).json(),
      async signIn(email, password) {
        // The sign-in limit is not under test here.
        edit({ db: accounts }, (db) => db.exec("DELETE FROM rateLimit"));
        const response = await post("/api/auth/sign-in/email", {
          email,
          password,
        });
        cookie = response.headers
          .getSetCookie()
          .map((value) => value.split(";")[0])
          .join("; ");
        return response.status;
      },
    };
  };
  return {
    child,
    origin,
    client,
    errors: () => errors,
    exited: () => child.exitCode !== null,
    setup: launch?.includes("#setup=") ? launch.split("=")[1] : null,
    db: accounts,
  };
}
function edit(server, work) {
  const db = server.db();
  try {
    db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=OFF");
    return work(db);
  } finally {
    db.close();
  }
}

try {
  const password = randomUUID();
  const west = await start("west", 4389);
  assert.ok(west.setup, "the first installation needs setup");
  const westAdmin = west.client();
  assert.equal(
    (await westAdmin.post("/account/setup", { token: west.setup, password }))
      .status,
    200,
  );
  const email = "west-" + adminEmail;
  assert.equal(await westAdmin.signIn(email, password), 200);
  const { user } = await westAdmin.json("/account");
  assert.equal(user.avatar, null);

  // Avatars are checked by content.
  const image = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const upload = (client, body) =>
    client.call("/account/avatar", { method: "POST", body });
  assert.equal((await upload(west.client(), image)).status, 401);
  assert.equal(
    (await upload(westAdmin, Buffer.from("<svg onload=alert(1)>"))).status,
    415,
  );
  assert.equal(
    (await upload(westAdmin, Buffer.concat([image, Buffer.alloc(262144)])))
      .status,
    413,
  );
  assert.equal((await upload(westAdmin, image)).status, 200);

  // A verified member, an unverified one and a passkey, all using real rows.
  const passkeyId = randomUUID();
  const memberId = randomUUID();
  edit(west, (db) => {
    const addUser = db.prepare(
      `INSERT INTO "user" SELECT ?,'Member',?,?,NULL,createdAt,updatedAt FROM "user" WHERE id=?`,
    );
    addUser.run(memberId, memberEmail, 1, user.id);
    addUser.run("unverified", "unverified@literalo.test", 0, user.id);
    db.prepare(
      `INSERT INTO account(id,accountId,providerId,userId,password,accessToken,createdAt,updatedAt)
       SELECT ?,?,'credential',?,password,'local-oauth-token',createdAt,updatedAt FROM account WHERE userId=?`,
    ).run(randomUUID(), memberId, memberId, user.id);
    db.prepare(
      `INSERT INTO passkey(id,name,publicKey,userId,credentialID,counter,deviceType,backedUp)
       VALUES(?,'Laptop','public-key',?,'credential',1,'singleDevice',0)`,
    ).run(passkeyId, user.id);
  });
  const issued = await (
    await westAdmin.post("/service-accounts", {
      name: "Assistant",
      projects: "*",
      scopes: ["Project:read"],
      days: 1,
    })
  ).json();
  assert.ok(issued.token);
  const synced = async (client) => {
    const status = await client.json("/account-sync");
    return status.syncedAt && !status.pending && !status.problem;
  };
  await delay(2100);
  await until(() => synced(westAdmin), "west to publish");

  const stored = postgres(
    `SELECT collection,id,body FROM literalo_accounts WHERE namespace='${namespace}'`,
  );
  const collections = stored.split("\n").map((line) => line.split("|")[0]);
  assert.deepEqual([...new Set(collections)].sort(), [
    "account",
    "admin",
    "avatar",
    "passkey",
    "service_accounts",
    "user",
  ]);
  const decoded = stored
    .split("\n")
    .map((line) => Buffer.from(line.split("|")[2], "base64").toString("latin1"))
    .join();
  for (const secret of [email, memberEmail, "public-key", "Assistant"])
    assert.ok(!stored.includes(secret) && !decoded.includes(secret));
  assert.ok(!stored.includes("unverified"));
  console.log("Accounts are published encrypted, without unverified users");

  // A fresh installation adopts the external administrator.
  const east = await start("east", 4390);
  assert.equal(east.setup, null, east.errors());
  const eastAdmin = east.client();
  assert.equal((await eastAdmin.json("/account")).setup, false);
  assert.equal(await eastAdmin.signIn(email, password), 200);
  const eastUser = (await eastAdmin.json("/account")).user;
  assert.equal(eastUser.id, user.id);
  assert.ok(eastUser.admin && eastUser.avatar);
  const picture = await eastAdmin.call("/account/avatar");
  assert.equal(picture.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await picture.arrayBuffer()), image);
  const passkeys = (client) =>
    client.json("/api/auth/passkey/list-user-passkeys");
  assert.equal((await passkeys(eastAdmin))[0].id, passkeyId);
  const eastMember = east.client();
  assert.equal(await eastMember.signIn(memberEmail, password), 200);
  assert.equal((await eastMember.call("/account-sync")).status, 403);
  edit(east, (db) => {
    assert.equal(
      db.prepare("SELECT count(*) AS n FROM email_outbox").get().n,
      0,
      "replication queues no email",
    );
    assert.equal(
      db.prepare("SELECT count(accessToken) AS n FROM account").get().n,
      0,
    );
  });
  const mcp = async (server, path = "/mcp", token = issued.token) =>
    (
      await fetch(server.origin + path, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "test", version: "1" },
          },
        }),
      })
    ).status;
  await until(async () => (await mcp(east)) === 200, "the service account");
  console.log("A new installation starts with the external administrator");

  // Changes flow back, end sessions elsewhere and revoke credentials.
  const next = randomUUID();
  assert.equal(
    (
      await eastMember.post("/api/auth/change-password", {
        currentPassword: password,
        newPassword: next,
        revokeOtherSessions: true,
      })
    ).status,
    200,
  );
  const westMember = west.client();
  assert.equal(await westMember.signIn(memberEmail, password), 200);
  await until(
    async () => !(await westMember.json("/account")).user,
    "the old session to end",
  );
  assert.equal(await west.client().signIn(memberEmail, password), 401);
  assert.equal(await west.client().signIn(memberEmail, next), 200);
  assert.ok((await westAdmin.json("/account")).user, "other users stay in");
  await eastAdmin.post("/service-accounts", { revoke: issued.id });
  await until(async () => (await mcp(west)) === 401, "the revocation");

  // Self-registered agents are known everywhere and stay after revoking.
  const read = { scopes: ["Project:read"], days: 7 };
  await westAdmin.post("/self-registration", {
    settings: { ...read, enabled: true, all: true },
  });
  const invite = await (
    await westAdmin.post("/self-registration", {
      ...read,
      name: "Nightly",
      projects: "*",
      valid: 7,
      capacity: 1,
    })
  ).json();
  const roaming = (server) => mcp(server, "/mcp?agent=roaming", invite.token);
  assert.equal(await roaming(west), 200);
  await until(async () => (await roaming(east)) === 200, "the agent");
  const agents = async (client) =>
    (await client.json("/service-accounts")).accounts.filter((x) => x.agent);
  const [here] = await agents(westAdmin);
  assert.equal((await agents(eastAdmin))[0].id, here.id);
  await eastAdmin.post("/self-registration", { revoke: invite.id });
  await until(async () => (await roaming(west)) === 401, "the revoked token");
  assert.equal((await agents(westAdmin))[0].id, here.id);
  await eastAdmin.call("/account/avatar", { method: "DELETE" });
  await until(
    async () => !(await westAdmin.json("/account")).user.avatar,
    "the avatar removal",
  );
  console.log("Password changes, revocations and removals replicate");

  // Member projects follow the member and never mix with other workspaces.
  const saveItem = async (client, item) =>
    (
      await (
        await client.post("/rpc/save", { json: { key: randomUUID(), item } })
      ).json()
    ).json;
  const items = async (client) =>
    (await (await client.post("/rpc/list", {})).json()).json.items;
  const project = (id, title) => ({
    id,
    kind: "Project",
    parent: null,
    revision: 0,
    title,
    data: {},
  });
  const shared = randomUUID();
  // Changing the password replaced the member's own session too.
  assert.equal((await eastMember.post("/rpc/list", {})).status, 401);
  assert.equal(await eastMember.signIn(memberEmail, next), 200);
  const memberNow = west.client();
  assert.equal(await memberNow.signIn(memberEmail, next), 200);
  assert.equal(await saveItem(westAdmin, project(shared, "Admin's")), "saved");
  assert.equal(await saveItem(memberNow, project(shared, "Member's")), "saved");
  const titled = async (client, title) =>
    (await items(client)).some(
      (item) => item.title === title && item.storage === "both",
    );
  await until(() => titled(eastMember, "Member's"), "the member project");
  await until(() => titled(eastAdmin, "Admin's"), "the administrator project");
  assert.deepEqual(
    (await items(eastMember)).map((item) => item.title),
    ["Member's"],
  );
  assert.ok(!(await items(eastAdmin)).some((x) => x.title === "Member's"));
  const [theirs] = await items(eastMember);
  assert.equal(
    await saveItem(eastMember, { ...theirs, title: "Edited in east" }),
    "saved",
  );
  await until(() => titled(memberNow, "Edited in east"), "the member edit");
  assert.ok(await titled(westAdmin, "Admin's"));
  assert.equal(
    postgres(
      `SELECT count(*) FROM literalo_sync_log WHERE namespace='${namespace}' AND owner IS NOT NULL`,
    ),
    "0",
    "older versions cannot see member records",
  );
  // Deleting reaches everyone and wins over an edit made while offline.
  const doomed = {
    id: randomUUID(),
    kind: "Project",
    parent: null,
    revision: 0,
    title: "Doomed",
    data: {},
  };
  assert.equal(await saveItem(westAdmin, doomed), "saved");
  const row = async (client) =>
    (await items(client)).find(({ id }) => id === doomed.id);
  await until(async () => await row(eastAdmin), "the project in the east");
  const gone = { ...doomed, id: randomUUID(), title: "Gone" };
  assert.equal(await saveItem(eastAdmin, gone), "saved");
  const holds = (id) => async (client) =>
    (await items(client)).some((item) => item.id === id);
  await until(() => holds(gone.id)(westAdmin), "the other project");
  const feature = {
    ...doomed,
    id: randomUUID(),
    kind: "Feature",
    parent: doomed.id,
    title: "Shared",
  };
  assert.equal(await saveItem(westAdmin, feature), "saved");
  await until(() => holds(feature.id)(eastAdmin), "the feature");
  const record = async (client, note) => {
    const response = await client.post("/rpc/patch", {
      json: { key: randomUUID(), id: feature.id, change: { note } },
    });
    assert.equal((await response.json()).json, "saved");
  };
  // At the same moment, so neither installation knows the other point.
  await Promise.all([record(westAdmin, "west"), record(eastAdmin, "east")]);
  const notes = async (client) =>
    (await items(client))
      .find(({ id }) => id === feature.id)
      .history.map(({ note }) => note ?? "added")
      .sort()
      .join();
  for (const client of [westAdmin, eastAdmin])
    await until(
      async () => (await notes(client)) === "added,east,west",
      "the points of both installations",
    );
  const removeItem = async (client, { id, title }) =>
    (
      await (
        await client.post("/rpc/remove", {
          json: { key: randomUUID(), id, name: title },
        })
      ).json()
    ).json;
  assert.equal(await removeItem(eastAdmin, gone), "saved");
  await until(async () => !(await holds(gone.id)(westAdmin)), "the deletion");
  assert.equal(
    postgres(
      `SELECT count(*) FROM literalo_sync_log WHERE namespace='${namespace}' AND body LIKE '%"Gone"%'`,
    ),
    "0",
    "the external database forgets the content",
  );
  console.log("Member projects sync separately from the administrator's");

  // A stale offline edit cannot bring a removed passkey back.
  await stop(east);
  assert.equal(
    (
      await westAdmin.post("/api/auth/passkey/delete-passkey", {
        id: passkeyId,
      })
    ).status,
    200,
  );
  await delay(2100);
  await until(() => synced(westAdmin), "the passkey removal");
  // The same for a project, whose offline copy has even more revisions.
  assert.equal(await removeItem(westAdmin, doomed), "saved");
  await until(
    () =>
      postgres(
        `SELECT count(*) FROM literalo_sync_log WHERE namespace='${namespace}' AND record_id='${doomed.id}' AND body LIKE '%"deleted":true%'`,
      ) === "1",
    "the project deletion",
  );
  const offlineDb = new DatabaseSync(join(dir, "east", "workspaces.sqlite"));
  offlineDb
    .prepare(
      "UPDATE items SET body=json_set(body,'$.title','Edited offline','$.revision',9) WHERE id=?",
    )
    .run(doomed.id);
  assert.equal(
    offlineDb
      .prepare("SELECT count(*) AS n FROM sync_outbox WHERE id=?")
      .get(doomed.id).n,
    1,
    "the offline edit waits for sync",
  );
  offlineDb.close();
  edit(east, (db) =>
    db.prepare("UPDATE passkey SET counter=9 WHERE id=?").run(passkeyId),
  );
  const eastAgain = await start("east", 4390);
  const returning = eastAgain.client();
  assert.equal(await returning.signIn(email, password), 200);
  await until(
    async () => !(await passkeys(returning)).length,
    "the passkey to disappear",
  );
  await until(() => synced(returning), "east to settle");
  await until(async () => !(await row(returning)), "the project to disappear");
  await delay(2500);
  assert.ok(!(await row(westAdmin)), "an offline edit restores nothing");
  assert.ok(!(await row(returning)));
  assert.equal((await passkeys(westAdmin)).length, 0);
  console.log("Deletions win over stale offline edits");

  // An unused placeholder hands its records to the external administrator.
  const home = join(dir, "south");
  const placeholder = await start("south", 4391, null);
  assert.ok(placeholder.setup);
  const oldId = edit(placeholder, (db) =>
    db.prepare(`SELECT id FROM "user"`).get(),
  ).id;
  await stop(placeholder);
  const draft = randomUUID();
  const workspaceDb = new DatabaseSync(join(home, "workspaces.sqlite"));
  workspaceDb.prepare("INSERT INTO items VALUES(?,?,?)").run(
    oldId,
    draft,
    JSON.stringify({
      id: draft,
      kind: "Project",
      parent: null,
      title: "Local draft",
      data: {},
      revision: 1,
    }),
  );
  workspaceDb.close();
  const south = await start("south", 4391);
  assert.equal(south.setup, null, south.errors());
  const southAdmin = south.client();
  assert.equal(await southAdmin.signIn(email, password), 200);
  const list = await (await southAdmin.post("/rpc/list", {})).json();
  assert.ok(list.json.items.some((item) => item.id === draft));
  console.log("An unused placeholder hands over its records");

  // Independent administrators are never merged.
  const before = await start("north", 4392, null);
  const own = randomUUID();
  const northAdmin = before.client();
  await northAdmin.post("/account/setup", {
    token: before.setup,
    password: own,
  });
  await stop(before);
  const outsider = randomUUID();
  const northDb = new DatabaseSync(join(dir, "north", "workspaces.sqlite"));
  northDb
    .prepare("INSERT INTO items VALUES(?,?,?)")
    .run(
      "north-member",
      outsider,
      JSON.stringify(project(outsider, "Private")),
    );
  northDb.close();
  const count = () =>
    postgres(
      `SELECT count(*),max(seq) FROM literalo_accounts WHERE namespace='${namespace}'`,
    );
  const rows = count();
  const north = await start("north", 4392);
  const northAgain = north.client();
  assert.equal(await northAgain.signIn("north-" + adminEmail, own), 200);
  await until(
    async () => (await northAgain.json("/account-sync")).problem === "admin",
    "the administrator mismatch",
  );
  await delay(2500);
  assert.equal(count(), rows);
  assert.equal(
    postgres(
      `SELECT count(*) FROM literalo_sync_log WHERE record_id='${outsider}'`,
    ),
    "0",
    "a refused installation keeps its members' projects",
  );
  assert.equal(await north.client().signIn(email, password), 401);
  console.log("Installations with different administrators stay separate");

  const target = { database, namespace, accountsKey };
  const wrong = await start("wrong", 4393, {
    ...target,
    accountsKey: randomBytes(32).toString("base64url"),
  });
  assert.ok(wrong.exited());
  assert.match(wrong.errors(), /accountsKey does not match/);
  const offline = await start("offline", 4393, {
    ...target,
    database: "postgres://nobody:secret@127.0.0.1:1/none",
  });
  assert.ok(offline.exited());
  assert.match(offline.errors(), /Could not fetch accounts/);

  // Someone with database access cannot swap records between accounts.
  await stop(eastAgain);
  postgres(
    `UPDATE literalo_accounts AS a SET body=b.body,seq=nextval('literalo_accounts_seq')
     FROM literalo_accounts AS b WHERE a.namespace='${namespace}' AND b.namespace=a.namespace
     AND a.collection='account' AND b.collection='account' AND a.id<>b.id`,
  );
  await until(
    async () => (await westAdmin.json("/account-sync")).problem === "key",
    "tampering to be noticed",
  );
  assert.equal(await west.client().signIn(email, password), 200);
  console.log("Wrong keys, outages at first start and tampering are refused");
} finally {
  for (const child of children) await stop(child);
  postgres(
    `DELETE FROM literalo_accounts WHERE namespace='${namespace}'; DELETE FROM literalo_sync_log WHERE namespace LIKE '${namespace}%'`,
  );
  rmSync(dir, { recursive: true, force: true });
}
