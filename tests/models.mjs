// Large files: upload in parts, access, removal and recovery.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
// prettier-ignore
import { addMember, end, endAll, project, recoverable, start, until } from "./server.mjs";

const part = 4 * 1024 * 1024;
const password = randomUUID();
const dir = mkdtempSync(join(tmpdir(), "lit-models-"));
const home = join(dir, "home");
mkdirSync(home);
const sum = (bytes) => createHash("sha256").update(bytes).digest("hex");
const send = async (client, bytes, i, options = {}) => {
  const { hash = sum(bytes), size = bytes.length } = options;
  const body = options.body ?? bytes.subarray(i * part, (i + 1) * part);
  const response = await client.call(`/files/${hash}/${i}?size=${size}`, {
    ...{ method: "PUT", body },
    headers: { "Content-Type": "application/octet-stream", ...options.headers },
  });
  return response.ok ? (await response.json()).state : response.status;
};
const asset = (parent, blob, extra = {}) => ({
  ...{ id: randomUUID(), kind: "Asset", parent, revision: 0 },
  ...{ title: "Engine", data: { License: "Own work" } },
  file: {
    name: "a.glb",
    type: "model/gltf-binary",
    content: "",
    blob,
    ...extra,
  },
});
const stored = (at = home, hash = "%") => {
  const db = new DatabaseSync(join(at, "workspaces.sqlite"));
  db.exec("PRAGMA busy_timeout=5000");
  const { n } = db
    .prepare("SELECT count(*) AS n FROM file_parts WHERE hash LIKE ?")
    .get(hash);
  db.close();
  return n;
};
try {
  let server = await start(home, 4386);
  let client = server.client();
  await client.post("/account/setup", { token: server.setup, password });
  addMember(home, "member@literalo.test");
  await client.signIn("admin@literalo.invalid", password);
  const member = server.client();
  await member.signIn("member@literalo.test", password);
  const atlas = project("Atlas");
  assert.equal(await client.save(atlas), "saved");
  const other = project("Other");
  assert.equal(await member.save(other), "saved");

  // Two parts, in any order, and again.
  const model = Buffer.concat([Buffer.from("glTF"), randomBytes(part + 1000)]);
  const blob = sum(model);
  assert.equal(await send(server.client(), model, 0), 401);
  assert.equal(
    await send(client, model, 0, { headers: { origin: "https://evil.test" } }),
    403,
  );
  assert.equal(await send(client, model, 1), "more");
  assert.notEqual(await client.save(asset(atlas.id, blob)), "saved");
  assert.equal(await send(client, model, 1), "more");
  assert.equal(await send(client, model, 0), "ready");
  assert.equal(await send(client, model, 0), "ready");

  // What does not fit is refused and leaves nothing behind.
  const parts = stored();
  assert.equal(parts, 2);
  const wrong = { hash: "0".repeat(64) };
  const small = randomBytes(100);
  for (const [bytes, i, options] of [
    [small, 0, wrong],
    [small, 1, {}],
    [small, 0, { size: 101 }],
    [small, 0, { size: 101 * 1024 * 1024 }],
    [small, 0, { size: -1 }],
    [small, 0, { size: "x" }],
  ])
    assert.ok((await send(client, bytes, i, options)) >= 400);
  assert.equal(stored(), parts);

  // Knowing the name of a file is not enough to use it.
  assert.notEqual(await member.save(asset(other.id, blob)), "saved");
  assert.notEqual(
    await client.save(asset(atlas.id, blob, { type: "image/svg+xml" })),
    "saved",
  );
  const engine = asset(atlas.id, blob);
  assert.equal(await client.save(engine), "saved");
  const [saved] = (await client.items()).filter((x) => x.id === engine.id);
  assert.equal(saved.file.content, "");
  assert.equal(saved.file.size, model.length);
  const address = `/attachments/${engine.id}/${blob}`;
  const response = await client.call(address);
  assert.equal(response.status, 200);
  assert.equal(
    response.headers.get("content-type"),
    "application/octet-stream",
  );
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), model);
  assert.equal((await member.call(address)).status, 404);
  assert.equal((await server.client().call(address)).status, 401);
  assert.equal(await client.save({ ...saved, title: "Renamed" }), "saved");
  console.log("Large files arrive in parts and only their owner reads them");

  // Photos may be large too, but not as large, and vector pictures may not.
  const photo = Buffer.concat([Buffer.from([255, 216]), randomBytes(part)]);
  const [name, hash] = ["a.jpg", sum(photo)];
  await send(client, photo, 0);
  assert.equal(await send(client, photo, 1), "ready");
  const refused = { name: "a.svg", type: "image/svg+xml" };
  assert.notEqual(await client.save(asset(atlas.id, hash, refused)), "saved");
  const taken = asset(atlas.id, hash, { name, type: "image/jpeg" });
  assert.equal(await client.save(taken), "saved");
  const seen = await client.call(`/attachments/${taken.id}/${hash}`);
  assert.deepEqual(Buffer.from(await seen.arrayBuffer()), photo);
  const wide = Buffer.concat([photo, Buffer.alloc(47 * 1024 * 1024)]);
  for (let i = 0; i * part < wide.length; i++) await send(client, wide, i);
  const huge = asset(atlas.id, sum(wide), { name, type: "image/jpeg" });
  assert.notEqual(await client.save(huge), "saved");
  const forget = await client.post("/rpc/remove", {
    json: { key: randomUUID(), id: taken.id, name: "Engine" },
  });
  assert.equal((await forget.json()).json, "saved");
  console.log("Photos have a limit of their own");

  // A recovery file has them too.
  await end(server, "SIGKILL");
  const [file] = recoverable(home);
  const lost = join(dir, "lost");
  mkdirSync(lost);
  copyFileSync(join(home, file), join(lost, file));
  server = await start(lost, 4386, { LITERALO_RECOVER: "yes" });
  client = server.client();
  await client.signIn("admin@literalo.invalid", password);
  const again = await client.call(address);
  assert.deepEqual(Buffer.from(await again.arrayBuffer()), model);
  console.log("Recovery files hold large files");

  // Two assets share a file, which goes with the last one.
  const second = asset(atlas.id, blob);
  assert.equal(await client.save(second), "saved");
  const remove = async (id, name) => {
    const response = await client.post("/rpc/remove", {
      json: { key: randomUUID(), id, name },
    });
    assert.equal((await response.json()).json, "saved");
  };
  await remove(engine.id, "Renamed");
  assert.equal(stored(lost, blob), 2);
  await remove(second.id, "Engine");
  await until(() => !stored(lost, blob), "the parts to be removed");
  console.log("Files without an asset are removed");
} finally {
  await endAll();
  rmSync(dir, { recursive: true, force: true });
}
