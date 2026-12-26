import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
// prettier-ignore
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, rmSync, writeSync, closeSync, statSync } from "node:fs";
import { connect, createServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
// prettier-ignore
import { addMember, command, end, endAll, environment, project, recoverable, start, until } from "./server.mjs";

const dir = mkdtempSync(join(tmpdir(), "lit-recovery-"));
const password = randomUUID();
const admin = "admin@literalo.invalid";
const recover = { LITERALO_RECOVER: "yes" };
const place = (name) => {
  const home = join(dir, name);
  mkdirSync(home);
  return home;
};
const titles = async (client) =>
  (await client.items()).map((item) => item.title).sort();
async function signedIn(server, email = admin, secret = password) {
  const client = server.client();
  assert.equal(await client.signIn(email, secret), 200, server.errors());
  return client;
}
async function setUp(home, port, extra) {
  const server = await start(home, port, extra);
  const { status } = await server
    .client()
    .post("/account/setup", { token: server.setup, password });
  assert.equal(status, 200);
  return server;
}
const issue = async (client) =>
  (
    await client.post("/service-accounts", {
      name: "Assistant",
      projects: "*",
      scopes: ["Project:read"],
      days: 1,
    })
  ).json();
const mcp = async (server, token) =>
  (
    await fetch(server.origin + "/mcp", {
      headers: { Authorization: "Bearer " + token },
    })
  ).status;

/** Without an external database the file is a complete backup. */
async function backup() {
  const home = place("alone");
  let server = await setUp(home, 4382);
  addMember(home, "member@literalo.test");
  let client = await signedIn(server);
  const member = await signedIn(server, "member@literalo.test");
  const first = project("First");
  assert.equal(await client.save(first), "saved");
  assert.equal(await member.save(project("Member's")), "saved");
  const { id, token } = await issue(client);
  await end(server, "SIGKILL");
  const [file] = recoverable(home);
  assert.ok(file, server.errors());
  const stored = new DatabaseSync(join(home, file), { readOnly: true });
  assert.equal(
    stored.prepare(`SELECT count(*) AS n FROM "accounts.sqlite:session"`).get()
      .n,
    0,
    "sessions are not backed up",
  );
  stored.close();

  // Nothing is recovered without consent.
  const lost = place("new-computer");
  copyFileSync(join(home, file), join(lost, file));
  server = await start(lost, 4382);
  assert.ok(server.setup);
  assert.match(server.errors(), /Recovery files are waiting/);
  await end(server);
  assert.deepEqual(recoverable(lost), [file]);
  server = await start(lost, 4382, recover);
  assert.equal(server.setup, undefined);
  client = await signedIn(server);
  assert.deepEqual(await titles(client), ["First"]);
  assert.deepEqual(
    await titles(await signedIn(server, "member@literalo.test")),
    ["Member's"],
  );
  assert.notEqual(await mcp(server, token), 401);
  assert.deepEqual(recoverable(lost), []);
  assert.ok(existsSync(join(lost, file.replace("recover", "recovered"))));
  await end(server);
  assert.deepEqual(recoverable(lost), [], "a normal stop needs no file");
  console.log("A full backup restores an empty installation after consent");

  // On the original databases, recovery never brings anything old back.
  server = await start(home, 4382);
  client = await signedIn(server);
  await client.post("/service-accounts", { revoke: id });
  const [item] = await client.items();
  assert.equal(await client.save({ ...item, title: "Newer" }), "saved");
  await end(server);
  assert.deepEqual(recoverable(home), [file]);
  server = await start(home, 4382, recover);
  assert.equal(await mcp(server, token), 401, "revocation is kept");
  client = await signedIn(server);
  assert.deepEqual(await titles(client), ["Newer"]);

  // A damaged database is set aside and rebuilt.
  await end(server, "SIGKILL");
  const path = join(home, "workspaces.sqlite");
  for (const end of ["-wal", "-shm"]) rmSync(path + end, { force: true });
  const handle = openSync(path, "r+");
  writeSync(handle, randomBytes(statSync(path).size - 100), 0, undefined, 100);
  closeSync(handle);
  server = await start(home, 4382, recover);
  client = await signedIn(server);
  assert.deepEqual(await titles(client), ["Newer"]);
  assert.ok(
    readdirSync(home).some((x) => x.startsWith("workspaces.sqlite.replaced-")),
  );
  console.log("Damaged databases are rebuilt, newer data and revocations stay");

  // Another administrator's file is refused and kept.
  await end(server, "SIGKILL");
  const [own] = recoverable(home);
  const other = place("other");
  server = await setUp(other, 4382);
  await end(server);
  copyFileSync(join(home, own), join(other, own));
  server = await start(other, 4382, recover);
  assert.match(server.errors(), /different administrator/);
  assert.deepEqual(recoverable(other), [own]);
  assert.deepEqual(await titles(await signedIn(server)), []);
  await end(server);
  console.log("Files of another administrator are refused");

  // In a terminal the person is asked.
  if (existsSync("/usr/bin/expect")) {
    const ask = async (answer) => {
      const child = spawn(
        "expect",
        [
          "-c",
          `set timeout 20
           spawn ${command.join(" ")}
           expect "Recover it now?" { send "${answer}\\r" } timeout { exit 3 }
           expect "MCP server" {} timeout { exit 4 }
           exec kill [exp_pid]
           expect eof`,
        ],
        { env: environment(home, 4382), stdio: ["ignore", "pipe", "inherit"] },
      );
      let text = "";
      child.stdout.on("data", (data) => (text += data));
      const [code] = await once(child, "close");
      assert.equal(code, 0, text);
      return text;
    };
    assert.match(await ask("n"), /full backup with \d+ records/);
    assert.deepEqual(recoverable(home), [own], "declining keeps the file");
    assert.match(await ask("y"), /Recovery finished/);
    assert.deepEqual(recoverable(home), []);
    console.log("The terminal asks before recovering");
  } else console.log("Skipped the terminal question, expect is missing");
}

/** With an external database the file holds only unsynced changes. */
async function delta() {
  const namespace = "recovery-" + randomUUID();
  // A proxy cuts the database off without touching the shared container.
  let online = true;
  const sockets = new Set();
  const proxy = createServer((socket) => {
    if (!online) return socket.destroy();
    const upstream = connect(5544, "127.0.0.1");
    for (const [from, to] of [
      [socket, upstream],
      [upstream, socket],
    ]) {
      sockets.add(from);
      from.on("error", () => {});
      from.on("close", () => (sockets.delete(from), to.destroy()));
      from.pipe(to);
    }
  });
  proxy.listen(5599, "127.0.0.1");
  await once(proxy, "listening");
  const cut = () => {
    online = false;
    for (const socket of sockets) socket.destroy();
  };
  const external = {
    LITERALO_SYNC: JSON.stringify({
      global: {
        database: "postgres://literalo:literalo-dev@127.0.0.1:5599/literalo",
        namespace,
        accountsKey: randomBytes(32).toString("base64url"),
      },
    }),
  };
  try {
    const home = place("synced");
    let server = await setUp(home, 4383, external);
    let client = await signedIn(server);
    assert.equal(await client.save(project("Synced")), "saved");
    const { id, token } = await issue(client);
    const settled = async (client) => {
      const status = await (await client.call("/account-sync")).json();
      const items = await client.items();
      return (
        status.syncedAt &&
        !status.pending &&
        items.every((item) => item.storage === "both")
      );
    };
    await until(() => settled(client), "the first sync");
    await end(server);
    assert.deepEqual(recoverable(home), [], "everything was synced");

    // A normal stop syncs the last change first.
    server = await start(home, 4383, external);
    client = await signedIn(server);
    await until(() => settled(client), "the sync after a restart");
    assert.equal(await client.save(project("Last moment")), "saved");
    await end(server);
    assert.deepEqual(recoverable(home), [], server.errors());
    console.log("A normal stop syncs the remaining changes");

    server = await start(home, 4383, external);
    client = await signedIn(server);
    await until(() => settled(client), "the sync before the outage");
    cut();
    const [edited] = await client.items();
    assert.equal(await client.save(project("Offline")), "saved");
    assert.equal(
      await client.save({ ...edited, title: "Edited offline" }),
      "saved",
    );
    await client.post("/service-accounts", { revoke: id });
    const next = randomUUID();
    assert.equal(
      (
        await client.post("/api/auth/change-password", {
          currentPassword: password,
          newPassword: next,
        })
      ).status,
      200,
    );
    await end(server, "SIGKILL");
    const [file] = recoverable(home);
    assert.ok(file, server.errors());
    const stored = new DatabaseSync(join(home, file), { readOnly: true });
    const rows = (table) => stored.prepare(`SELECT * FROM "${table}"`).all();
    assert.deepEqual(
      rows("workspaces.sqlite:sync_outbox")
        .map(({ body }) => JSON.parse(body).title)
        .sort(),
      ["Edited offline", "Offline"],
    );
    assert.equal(rows("workspaces.sqlite:items").length, 0);
    assert.equal(rows("accounts.sqlite:replica:user").length, 0);
    assert.equal(rows("accounts.sqlite:replica:account").length, 1);
    assert.equal(
      rows("service-accounts.sqlite:replica:service_accounts").length,
      1,
    );
    stored.close();
    console.log("The file holds only what was not synced");

    // The computer is lost. A new one gets the rest from the database.
    online = true;
    const fresh = place("replacement");
    copyFileSync(join(home, file), join(fresh, file));
    server = await start(fresh, 4384, { ...external, ...recover });
    assert.equal(server.setup, undefined, server.errors());
    client = await signedIn(server, admin, next);
    await until(
      async () =>
        (await titles(client)).length === 3 && (await settled(client)),
      "the recovered changes to sync",
    );
    const expected = ["Edited offline", "Offline"];
    await until(
      async () => (await titles(client)).includes(expected[0]),
      "the recovered edit",
    );
    const all = await titles(client);
    assert.ok(
      expected.every((title) => all.includes(title)),
      String(all),
    );
    assert.equal(await mcp(server, token), 401, "the revocation is recovered");
    assert.deepEqual(recoverable(fresh), []);

    // The original returns and agrees without repeating anything.
    const original = await start(home, 4383, { ...external, ...recover });
    const again = await signedIn(original, admin, next);
    await until(() => settled(again), "the original to settle");
    await delay(2500);
    assert.deepEqual(await titles(again), all);
    assert.deepEqual(await titles(client), all);
    console.log("Recovered changes reach every installation once");

    // Stopping while the database is away also leaves a file.
    cut();
    assert.equal(await again.save(project("Left behind")), "saved");
    await end(original);
    assert.equal(recoverable(home).length, 1);
    console.log("A normal stop during an outage saves the changes");
  } finally {
    cut();
    proxy.close();
    execFileSync(
      "docker",
      // prettier-ignore
      ["compose", "--profile", "sync", "exec", "-T", "sync-db", "psql", "-U", "literalo", "-d", "literalo", "-c",
        `DELETE FROM literalo_accounts WHERE namespace='${namespace}'; DELETE FROM literalo_sync_log WHERE namespace LIKE '${namespace}%'`],
      { stdio: "ignore" },
    );
  }
}

try {
  const results = await Promise.allSettled([backup(), delta()]);
  for (const { reason } of results) if (reason) console.error(reason);
  assert.ok(results.every(({ status }) => status === "fulfilled"));
} finally {
  await endAll();
  rmSync(dir, { recursive: true, force: true });
}
