// Starts isolated servers for the stress and recovery tests.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const children = [];
/** The source by default, or an executable given as the first argument. */
export const command = process.argv[2]
  ? [resolve(process.argv[2])]
  : ["bun", "server.ts"];
export const recoverable = (home) =>
  readdirSync(home).filter((name) =>
    /^literalo-\d{8}\.\d{5}\.recover\.db$/.test(name),
  );
export async function until(check, what, tries = 100) {
  for (let i = 0; i < tries; i++) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  throw Error("Timed out waiting for " + what);
}
export async function end(server, signal = "SIGTERM") {
  const { child } = server;
  if (child.exitCode === null && child.signalCode === null) {
    const done = once(child, "exit");
    child.kill(signal);
    await done;
  }
  // The recovery helper shares stderr, which closes when it is done too.
  await server.closed;
}
export async function endAll() {
  for (const server of children) await end(server, "SIGKILL");
}
export const environment = (home, port, extra = {}) => ({
  ...process.env,
  LITERALO_HOME: home,
  PORT: String(port),
  LITERALO_ADMIN_EMAIL: "admin@literalo.invalid",
  LITERALO_MAILPIT: "0",
  SMTP_HOST: "",
  GOOGLE_CLIENT_ID: "",
  OIDC_CLIENT_ID: "",
  LITERALO_SYNC_FILE: "",
  LITERALO_SYNC: "",
  ...extra,
});
export async function start(home, port, extra) {
  const origin = "http://localhost:" + port;
  const child = spawn(command[0], command.slice(1), {
    env: environment(home, port, extra),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  let errors = "";
  child.stdout.on("data", (data) => (output += data));
  child.stderr.on("data", (data) => (errors += data));
  const server = {
    child,
    origin,
    closed: once(child, "close"),
    output: () => output,
    errors: () => errors,
  };
  children.push(server);
  await until(
    () => output.includes("MCP server") || child.exitCode !== null,
    "the server to start",
  );
  if (child.exitCode !== null) throw Error("Server failed: " + errors);
  server.setup = output.match(/#setup=(\S+)/)?.[1];
  server.client = () => client(origin, home);
  return server;
}
export function client(origin, home) {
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
    async signIn(email, password) {
      // The sign-in limit has its own tests.
      const db = new DatabaseSync(join(home, "accounts.sqlite"));
      db.exec("PRAGMA busy_timeout=5000; DELETE FROM rateLimit");
      db.close();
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
    async items() {
      const response = await post("/rpc/list", {});
      if (!response.ok) throw Error("List failed: " + response.status);
      return (await response.json()).json.items;
    },
    async save(item) {
      const response = await post("/rpc/save", {
        json: { key: randomUUID(), item },
      });
      return response.ok ? (await response.json()).json : response.status;
    },
  };
}
export const project = (title, id = randomUUID()) => ({
  id,
  kind: "Project",
  parent: null,
  revision: 0,
  title,
  data: {},
});
/** Copies the administrator's password to a verified member. */
export function addMember(home, email) {
  const db = new DatabaseSync(join(home, "accounts.sqlite"));
  const id = randomUUID();
  db.exec("PRAGMA busy_timeout=5000");
  db.prepare(
    `INSERT INTO "user" SELECT ?,'Member',?,1,NULL,createdAt,updatedAt FROM "user" LIMIT 1`,
  ).run(id, email);
  db.prepare(
    `INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt)
     SELECT ?,?,'credential',?,password,createdAt,updatedAt FROM account LIMIT 1`,
  ).run(randomUUID(), id, id);
  db.close();
  return id;
}
