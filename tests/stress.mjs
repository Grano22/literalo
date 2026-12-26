import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
// prettier-ignore
import { addMember, end, endAll, project, recoverable, start, until } from "./server.mjs";

const dir = mkdtempSync(join(tmpdir(), "lit-stress-"));
const home = join(dir, "home");
const password = randomUUID();
const admin = "admin@literalo.invalid";
const member = "member@literalo.test";
const MB = 1024 * 1024;
const memory = (pid) =>
  Number(execFileSync("ps", ["-o", "rss=", "-p", String(pid)])) / 1024;
/** Sends many requests at once and counts the answers by status. */
async function flood(seconds, width, send) {
  const seen = {};
  const finish = performance.now() + seconds * 1000;
  await Promise.all(
    Array.from({ length: width }, async () => {
      while (performance.now() < finish) {
        let status = "dropped";
        try {
          const response = await send();
          status = response.status;
          if (status === 429 || status === 503)
            assert.ok(Number(response.headers.get("retry-after")) >= 1);
          await response.arrayBuffer();
        } catch (error) {
          if (error instanceof assert.AssertionError) throw error;
        }
        seen[status] = (seen[status] ?? 0) + 1;
      }
    }),
  );
  return seen;
}

try {
  const limit = 700;
  let server = await start(home, 4381, { LITERALO_MEMORY_MB: String(limit) });
  const attacker = server.client();
  await attacker.post("/account/setup", { token: server.setup, password });
  addMember(home, member);
  assert.equal(await attacker.signIn(admin, password), 200);
  const user = server.client();
  assert.equal(await user.signIn(member, password), 200);

  // Another user keeps working while one client and anonymous calls flood.
  let flooding = true;
  const times = [];
  const work = (async () => {
    while (flooding) {
      const begin = performance.now();
      assert.equal(await user.save(project("During the flood")), "saved");
      await user.items();
      times.push(performance.now() - begin);
      await delay(100);
    }
  })();
  const [signedIn, anonymous] = await Promise.all([
    flood(6, 150, () => attacker.post("/rpc/list", {})),
    flood(6, 150, () => server.client().call("/account")),
  ]);
  flooding = false;
  await work;
  times.sort((a, b) => a - b);
  const slow = times[Math.floor(times.length * 0.95)];
  console.log("Flood", { signedIn, anonymous, slow: Math.round(slow) + " ms" });
  assert.ok(signedIn[429] > 1000 && anonymous[429] > 1000);
  assert.ok(times.length >= 15 && slow < 2000);

  const streams = await Promise.all(
    Array.from({ length: 24 }, () => {
      const abort = new AbortController();
      return user
        .call("/events", { signal: abort.signal })
        .then(({ status }) => ({ status, abort }));
    }),
  );
  assert.equal(streams.filter(({ status }) => status === 200).length, 16);
  for (const { abort } of streams) abort.abort();
  await until(async () => {
    const abort = new AbortController();
    const { status } = await user.call("/events", { signal: abort.signal });
    abort.abort();
    return status === 200;
  }, "closed streams to free their places");
  console.log("Event streams are bounded and released");

  // Large bodies are refused before they fill the memory.
  let peak = 0;
  const watch = setInterval(
    () => (peak = Math.max(peak, memory(server.child.pid))),
    100,
  );
  const body = Buffer.alloc(9 * MB, "a");
  const send = (client) => () =>
    client.call("/rpc/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
  const [large, unknown] = await Promise.all([
    flood(6, 50, send(attacker)),
    flood(6, 50, send(server.client())),
  ]);
  clearInterval(watch);
  console.log("Large bodies", {
    large,
    unknown,
    peak: Math.round(peak) + " MB",
  });
  assert.equal(server.child.exitCode, null, server.errors());
  assert.ok(peak < limit * 1.5, "memory stays bounded");
  await until(
    async () => (await user.post("/rpc/list", {})).status === 200,
    "normal service after the flood",
    150,
  );
  console.log("The server recovers after the flood");

  // kill -9 during writes loses no save that was reported as saved.
  const saved = [];
  let writing = true;
  const writers = Array.from({ length: 12 }, async (_, i) => {
    const writer = i % 2 ? user : attacker;
    while (writing) {
      const item = project("Write " + i);
      const result = await writer.save(item).catch(() => "dropped");
      if (result === "saved") saved.push({ i, id: item.id });
      if (typeof result === "number") await delay(200);
    }
  });
  await delay(3000);
  const killed = end(server, "SIGKILL");
  writing = false;
  await Promise.all([killed, ...writers]);
  assert.ok(saved.length > 30, "writes were running: " + saved.length);
  const [file] = recoverable(home);
  assert.ok(file, "a recovery file after kill -9: " + server.errors());
  assert.equal(statSync(join(home, file)).mode & 0o777, 0o600);
  server = await start(home, 4381);
  const both = [server.client(), server.client()];
  await both[0].signIn(admin, password);
  await both[1].signIn(member, password);
  const present = new Set(
    (await Promise.all(both.map((client) => client.items())))
      .flat()
      .map(({ id }) => id),
  );
  assert.deepEqual(
    saved.filter(({ id }) => !present.has(id)),
    [],
  );
  console.log(`All ${saved.length} confirmed saves survived kill -9`);
  await end(server);

  // Without memory the server refuses work, saves a file and stops itself.
  server = await start(home, 4381, { LITERALO_MEMORY_MB: "20" });
  const client = server.client();
  await until(
    async () => (await client.call("/account")).status === 503,
    "requests to be refused",
  );
  await until(() => server.child.exitCode !== null, "the controlled stop");
  assert.equal(server.child.exitCode, 70);
  await server.closed;
  const files = recoverable(home);
  assert.equal(files.length, 1, "repeated crashes keep one file");
  assert.notEqual(files[0], file);
  console.log("Exhausted memory ends in a controlled stop with one file");
} finally {
  await endAll();
  rmSync(dir, { recursive: true, force: true });
}
