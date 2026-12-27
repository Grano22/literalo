// Kills Literalo and recovers its data on another computer. Runs with the executable
// on each system that has one: node tests/crash.mjs bin/literalo
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { end, endAll, project, recoverable, start } from "./server.mjs";

const folder = mkdtempSync(join(tmpdir(), "lit-crash-"));
const password = randomUUID();
const recover = { LITERALO_RECOVER: "yes" };
const [home, other] = ["home", "other"].map((name) => join(folder, name));
const titles = async (server) => {
  const client = server.client();
  const status = await client.signIn("admin@literalo.invalid", password);
  assert.equal(status, 200, server.errors());
  return (await client.items()).map(({ title }) => title);
};
try {
  for (const path of [home, other]) mkdirSync(path);
  let server = await start(home, 4373);
  const page = await fetch(server.origin + "/projects");
  assert.match(await page.text(), /<lit-app>/, "the page is in the program");
  const admin = server.client();
  await admin.post("/account/setup", { token: server.setup, password });
  await admin.signIn("admin@literalo.invalid", password);
  assert.equal(await admin.save(project("Kept")), "saved");
  await end(server, "SIGKILL");
  const [file] = recoverable(home);
  assert.ok(file, "a crash leaves a recovery file. " + server.errors());

  copyFileSync(join(home, file), join(other, file));
  server = await start(other, 4373, recover);
  assert.deepEqual(await titles(server), ["Kept"]);
  assert.deepEqual(recoverable(other), []);
  await end(server, "SIGKILL");

  // A damaged database is set aside, which needs files that nobody holds open.
  for (const part of ["-wal", "-shm"])
    rmSync(join(home, "workspaces.sqlite" + part), { force: true });
  writeFileSync(join(home, "workspaces.sqlite"), randomBytes(8192));
  server = await start(home, 4373, recover);
  assert.deepEqual(await titles(server), ["Kept"]);
  assert.ok(
    readdirSync(home).some((name) =>
      name.startsWith("workspaces.sqlite.replaced-"),
    ),
  );
  console.log("A crash loses nothing");
} finally {
  await endAll();
  rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
}
