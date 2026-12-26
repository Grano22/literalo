import { chromium } from "playwright-core";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const home = mkdtempSync(join(tmpdir(), "lit-accounts-"));
const address = randomUUID() + "@literalo.test";
const password = randomUUID();
const next = randomUUID();
const origin = "http://localhost:4398";
const browser = await chromium.launch({ channel: "chrome" });
let server;
async function start(outage = false) {
  server = spawn("bun", ["server.ts"], {
    env: {
      ...process.env,
      LITERALO_HOME: home,
      LITERALO_MAILPIT: outage ? "0" : "1",
      SMTP_HOST: outage ? "127.0.0.1" : "",
      SMTP_PORT: "1",
      SMTP_FROM: "dev@literalo.test",
      SMTP_USER: "test",
      SMTP_PASSWORD: "test",
      LITERALO_ADMIN_EMAIL: "admin@literalo.invalid",
      PORT: "4398",
      NODE_ENV: "development",
      OIDC_CLIENT_ID: "",
      GOOGLE_CLIENT_ID: "demo.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "test-only",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const [buf] = await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Server stopped");
    }),
  ]);
  return buf.toString().split("\n")[0].trim();
}
async function stop() {
  if (server?.exitCode === null && !server.signalCode) {
    const done = once(server, "exit");
    server.kill();
    await done;
  }
}
const mailpit = "http://127.0.0.1:8125/api/v1/";
async function message(subject, count = 1) {
  for (let i = 0; i < 50; i++) {
    const list = await (await fetch(mailpit + "messages?limit=100")).json();
    const matches = list.messages.filter(
      (m) =>
        m.To.some((to) => to.Address === address) &&
        m.Subject.includes(subject),
    );
    if (matches.length >= count)
      return (await fetch(mailpit + "message/" + matches[0].ID)).json();
    await delay(350);
  }
  throw Error("No mail for " + subject);
}
async function follow(p, subject, action) {
  const { Text } = await message(subject);
  const link = Text.split(/\s/).find((x) =>
    x.startsWith(origin + "/#" + action + "="),
  );
  if (!link) throw Error("No local action link");
  await p.goto("about:blank");
  await p.goto(link);
}
const p = await browser.newPage();
p.setDefaultTimeout(5000);
const click = (name) => p.getByRole("button", { name, exact: true }).click();
const fill = (label, value) => p.getByLabel(label, { exact: true }).fill(value);
const accountButton = "Account settings for Test member";
const signIn = async (password) => {
  await fill("Email *", address);
  await fill("Password *", password);
  await click("Sign in");
  await p.getByRole("button", { name: accountButton, exact: true }).waitFor();
  await click("Settings");
  await p.getByRole("button", { name: "Test MCP as Test member" }).waitFor();
  assert.deepEqual(
    (await p.getByRole("tab").allInnerTexts()).map((name) => name.trim()),
    ["Accounts", "Self-registration"],
  );
  assert.equal(await p.locator("lit-email-settings").count(), 0);
  await click("Projects");
};
try {
  const legacy = new DatabaseSync(join(home, "workspace.sqlite"));
  legacy.exec("CREATE TABLE items(id TEXT PRIMARY KEY,body TEXT NOT NULL)");
  const id = randomUUID();
  legacy.prepare("INSERT INTO items VALUES(?,?)").run(
    id,
    JSON.stringify({
      id,
      kind: "Project",
      parent: null,
      title: "Private original",
      data: {},
      revision: 1,
    }),
  );
  legacy.close();
  const url = await start();
  const admin = await browser.newPage();
  await admin.goto(url);
  const adminPassword = randomUUID();
  await admin.getByLabel("New password").fill(adminPassword);
  await admin.getByRole("button", { name: "Set up administrator" }).click();
  await admin.getByText("Private original →").waitFor();
  assert.equal(
    (
      await admin.request.post(origin + "/account/setup", {
        headers: { origin },
        data: { token: url.split("=")[1], password: randomUUID() },
      })
    ).status(),
    403,
  );
  assert.equal(
    (
      await admin.request.post(origin + "/rpc/list", {
        headers: { origin: "https://example.test" },
        data: {},
      })
    ).status(),
    403,
  );
  const mailSettings = origin + "/email-settings";
  const testMail = await admin.request.post(mailSettings, {
    headers: { origin },
    data: { action: "test", mode: "mailpit" },
  });
  assert.equal(testMail.status(), 200);
  const testedMail = await testMail.json();
  assert.ok(testedMail.lastTest.ok);
  assert.ok(testedMail.lastTest.testedAt);
  assert.equal(testedMail.outbox.total, 0);
  const saveMail = await admin.request.post(mailSettings, {
    headers: { origin },
    data: { action: "save", mode: "mailpit" },
  });
  assert.equal((await saveMail.json()).source, "database");
  await admin.request.post(mailSettings, {
    headers: { origin },
    data: { action: "reset" },
  });
  const google = await p.request.post(origin + "/api/auth/sign-in/social", {
    headers: { origin },
    data: {
      provider: "google",
      callbackURL: origin + "/",
      disableRedirect: true,
    },
  });
  const authorize = new URL((await google.json()).url);
  assert.equal(authorize.hostname, "accounts.google.com");
  assert.ok(authorize.searchParams.get("state"));
  assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
  assert.equal(
    authorize.searchParams.get("redirect_uri"),
    origin + "/api/auth/callback/google",
  );
  await p.goto(origin);
  await click("Create account");
  await fill("Name *", "Test member");
  await fill("Email *", address);
  await fill("New password *", password);
  await click("Create account");
  await p.getByText(/Check your inbox/).waitFor();
  assert.equal((await p.request.get(origin + "/events")).status(), 401);
  await message("account was created");
  await follow(p, "Verify your", "verify");
  await p.getByText(/Email verified/).waitFor();
  await signIn(password);
  assert.equal((await p.request.get(mailSettings)).status(), 403);
  await p.getByText("No projects yet").waitFor();
  const attack = await p.request.post(origin + "/rpc/save", {
    headers: { origin },
    data: {
      json: {
        key: randomUUID(),
        item: {
          id,
          kind: "Project",
          parent: null,
          title: "Member",
          data: {},
          revision: 1,
        },
      },
    },
  });
  assert.equal((await attack.json()).json, "conflict");
  console.log(
    "Verified registration, legacy migration and workspace isolation",
  );
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await click(accountButton);
  await click("Add passkey");
  await p.getByRole("button", { name: "Remove", exact: true }).waitFor();
  await click("Sign out");
  await click("Sign in with a passkey");
  await click(accountButton);
  await click("Remove");
  await p
    .getByRole("button", { name: "Remove", exact: true })
    .waitFor({ state: "hidden" });
  console.log("Verified passkey registration, sign-in and removal");
  await click("Change password");
  await fill("Current password *", password);
  await fill("New password *", next);
  await click("Change password");
  await p.getByText("Password updated.", { exact: true }).waitFor();
  await message("password was updated");
  await click("Sign out");
  await click("Forgot password?");
  await fill("Email *", address);
  await click("Request password reset");
  await p.getByText(/reset link is on its way/).waitFor();
  await follow(p, "Reset your", "reset");
  await fill("New password *", password);
  await click("Reset password");
  await p.getByText(/Password updated. Sign in again/).waitFor();
  await message("password was updated", 2);
  await signIn(password);
  console.log("Verified password changes, reset and notifications");
  await p.goto("about:blank");
  await stop();
  const db = new DatabaseSync(join(home, "accounts.sqlite"));
  db.prepare(
    "INSERT INTO email_outbox(kind,recipient,name,lease,due) VALUES('created',?,'Recovery','interrupted',unixepoch()-1)",
  ).run(address);
  await start(true);
  for (let i = 0; i < 35; i++) {
    const row = db
      .prepare(
        "SELECT attempts,lease FROM email_outbox WHERE recipient=? AND name='Recovery'",
      )
      .get(address);
    if (row.attempts && !row.lease) break;
    await delay(100);
  }
  const retry = db
    .prepare(
      "SELECT attempts,lease FROM email_outbox WHERE recipient=? AND name='Recovery'",
    )
    .get(address);
  assert.ok(retry.attempts > 0 && retry.lease === null);
  const failedMail = await (await admin.request.get(mailSettings)).json();
  assert.equal(failedMail.lastTest.testedAt, testedMail.lastTest.testedAt);
  assert.ok(failedMail.outbox.retrying >= 1 && failedMail.outbox.total >= 1);
  assert.ok(!JSON.stringify(failedMail).includes(address));
  await stop();
  db.close();
  await start();
  await message("account was created", 2);
  console.log("Recovered an interrupted mail lease after restart");
} catch (e) {
  console.error((await p.locator("body").innerText()).slice(-450));
  throw e;
} finally {
  await stop();
  await browser.close();
  rmSync(home, { recursive: true, force: true });
}
