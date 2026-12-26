import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const dir = mkdtempSync(join(tmpdir(), "lit-sync-"));
const namespace = "test-" + randomUUID();
const global = {
  database: "postgres://literalo:literalo-dev@127.0.0.1:5544/literalo",
  namespace,
  s3: {
    endpoint: "http://127.0.0.1:9100",
    bucket: "literalo-sync",
    accessKeyId: "literalo-dev",
    secretAccessKey: "literalo-dev-secret",
  },
};
const project = randomUUID();
/** This project has no S3. */
const plain = randomUUID();
const noS3 = { database: global.database, namespace: namespace + "-plain" };
const target = { ...global, namespace: namespace + "-project" };
const children = [];
const container = (action) =>
  execFileSync("docker", ["compose", "--profile", "sync", action, "sync-db"], {
    stdio: "ignore",
  });
async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const done = once(child, "exit");
    child.kill();
    await done;
  }
}
async function replica(port, name, existingCookie, file = "") {
  const origin = "http://localhost:" + port;
  const child = spawn("bun", ["server.ts"], {
    env: {
      ...process.env,
      LITERALO_HOME: join(dir, name),
      PORT: String(port),
      LITERALO_ADMIN_EMAIL: "admin@literalo.invalid",
      LITERALO_MAILPIT: "0",
      SMTP_HOST: "",
      GOOGLE_CLIENT_ID: "",
      OIDC_CLIENT_ID: "",
      LITERALO_SYNC_FILE: file,
      LITERALO_SYNC: JSON.stringify({
        global,
        projects: { [project]: target, [plain]: noS3 },
      }),
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  children.push(child);
  let cookies = existingCookie ?? "";
  const post = (path, body) =>
    fetch(origin + path, {
      method: "POST",
      headers: { origin, cookie: cookies, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const [buf] = await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("Server stopped");
    }),
  ]);
  const password = randomUUID();
  const url = new URL(buf.toString().split("\n")[0].trim());
  if (!existingCookie) {
    assert.equal(
      (await post("/account/setup", { token: url.hash.slice(7), password }))
        .status,
      200,
    );
    const login = await post("/api/auth/sign-in/email", {
      email: "admin@literalo.invalid",
      password,
    });
    assert.equal(login.status, 200);
    cookies = login.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
  }
  return {
    child,
    cookies,
    settings: () =>
      fetch(origin + "/sync-settings", { headers: { cookie: cookies } }),
    editSettings: (data) => post("/sync-settings", data),
    anonymousSettings: () => fetch(origin + "/sync-settings"),
    list: async () => (await (await post("/rpc/list", {})).json()).json.items,
    save: async (item) =>
      (
        await (
          await post("/rpc/save", { json: { key: randomUUID(), item } })
        ).json()
      ).json,
    send: async (hash, part, size, body) =>
      (
        await (
          await fetch(`${origin}/files/${hash}/${part}?size=${size}`, {
            method: "PUT",
            headers: {
              ...{ origin, cookie: cookies },
              "Content-Type": "application/octet-stream",
            },
            body,
          })
        ).json()
      ).state,
    attachment: (id, hash) =>
      fetch(origin + "/attachments/" + id + "/" + hash, {
        headers: { cookie: cookies },
      }),
    anonymous: (id, hash) => fetch(origin + "/attachments/" + id + "/" + hash),
  };
}
async function waitFor(replica, predicate) {
  for (let i = 0; i < 60; i++) {
    const result = (await replica.list()).find(predicate);
    if (result) return result;
    await delay(250);
  }
  throw Error("Replication timed out");
}
try {
  const west = await replica(4394, "west");
  const east = await replica(4395, "east");
  const bytes = Buffer.from("Lazy download " + randomUUID());
  const globalProject = randomUUID();
  assert.equal(
    await west.save({
      id: globalProject,
      kind: "Project",
      parent: null,
      revision: 0,
      title: "Global",
      data: {},
    }),
    "saved",
  );
  assert.equal(
    await west.save({
      id: project,
      kind: "Project",
      parent: null,
      revision: 0,
      title: "Overrides global",
      data: {},
      file: {
        name: "notes.txt",
        type: "text/plain",
        content: bytes.toString("base64"),
      },
    }),
    "saved",
  );
  assert.equal(
    await west.save({
      ...{ id: plain, kind: "Project", parent: null, revision: 0 },
      ...{ title: "Without S3", data: {} },
    }),
    "saved",
  );
  const pulled = await waitFor(east, (x) => x.id === project);
  assert.equal(pulled.storage, "both");
  assert.equal(pulled.file.content, "");
  assert.match(pulled.file.blob, /^[a-f0-9]{64}$/);
  assert.equal((await east.anonymous(project, pulled.file.blob)).status, 401);
  assert.equal(
    (await east.attachment(randomUUID(), pulled.file.blob)).status,
    404,
  );
  const response = await east.attachment(project, pulled.file.blob);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  const cached = await waitFor(
    east,
    (x) => x.id === project && !!x.file?.content,
  );
  assert.equal(
    await east.save({ ...cached, title: "Edited in east" }),
    "saved",
  );
  await waitFor(
    west,
    (x) =>
      x.id === project && x.title === "Edited in east" && x.storage === "both",
  );
  await waitFor(east, (x) => x.id === globalProject && x.storage === "both");
  // Assets stay without content in lists, also after someone opened them.
  const drawing = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>");
  const asset = randomUUID();
  assert.equal(
    await west.save({
      id: asset,
      kind: "Asset",
      parent: project,
      revision: 0,
      title: "Drawing",
      data: { License: "Own work" },
      file: {
        name: "drawing.svg",
        type: "image/svg+xml",
        content: drawing.toString("base64"),
      },
    }),
    "saved",
  );
  const arrived = await waitFor(east, (x) => x.id === asset);
  const opened = await east.attachment(asset, arrived.file.blob);
  assert.equal(opened.headers.get("content-type"), "image/svg+xml");
  assert.equal(opened.headers.get("content-disposition"), "attachment");
  assert.deepEqual(Buffer.from(await opened.arrayBuffer()), drawing);
  assert.equal((await east.anonymous(asset, arrived.file.blob)).status, 401);
  const same = await waitFor(east, (x) => x.id === asset);
  assert.equal(same.file.content, "");
  assert.equal(await east.save({ ...same, title: "Renamed" }), "saved");
  const back = await waitFor(
    west,
    (x) => x.id === asset && x.title === "Renamed",
  );
  assert.deepEqual(
    Buffer.from(
      await (await west.attachment(asset, back.file.blob)).arrayBuffer(),
    ),
    drawing,
  );
  // Large files travel in parts, to S3 or else to PostgreSQL.
  const part = 4 * 1024 * 1024;
  for (const parent of [project, plain]) {
    const model = Buffer.concat([Buffer.from("glTF"), randomBytes(part + 9)]);
    const blob = createHash("sha256").update(model).digest("hex");
    for (const i of [0, 1])
      assert.equal(
        await west.send(
          ...[blob, i, model.length],
          model.subarray(i * part, (i + 1) * part),
        ),
        i ? "ready" : "more",
      );
    const id = randomUUID();
    assert.equal(
      await west.save({
        ...{ id, kind: "Asset", parent, revision: 0 },
        ...{ title: "Model", data: {} },
        file: { name: "a.glb", type: "model/gltf-binary", content: "", blob },
      }),
      "saved",
    );
    const { file } = await waitFor(east, (x) => x.id === id);
    assert.equal(file.size, model.length);
    // The second time it comes from this installation.
    for (let i = 0; i < 2; i++)
      assert.deepEqual(
        Buffer.from(await (await east.attachment(id, blob)).arrayBuffer()),
        model,
      );
  }
  console.log("Large files are synced through S3 and PostgreSQL");
  assert.equal((await east.anonymousSettings()).status, 401);
  const scope = project;
  const draft = {
    scope,
    namespace: target.namespace + "-edited",
    database: "",
    s3: { ...target.s3, secretAccessKey: "" },
  };
  const tested = await (
    await east.editSettings({ ...draft, action: "test" })
  ).json();
  const testedTarget = tested.targets.find((entry) => entry.scope === scope);
  assert.ok(testedTarget.lastTest.database && testedTarget.lastTest.s3);
  assert.ok(!testedTarget.lastTest.matchesSaved);
  assert.ok(testedTarget.lastTest.testedAt);
  assert.ok(!JSON.stringify(tested).includes(global.s3.secretAccessKey));
  assert.ok(!JSON.stringify(tested).includes("literalo-dev@"));
  const saved = await (
    await east.editSettings({ ...draft, action: "save" })
  ).json();
  assert.ok(
    saved.restartRequired &&
      saved.targets.find((entry) => entry.scope === scope).lastTest
        .matchesSaved,
  );
  await stop(east.child);
  const restarted = await replica(4395, "east", east.cookies);
  const retained = await (await restarted.settings()).json();
  assert.equal(retained.restartRequired, false);
  assert.equal(
    retained.targets.find((entry) => entry.scope === scope).namespace,
    draft.namespace,
  );
  assert.equal(
    retained.targets.find((entry) => entry.scope === scope).lastTest.testedAt,
    testedTarget.lastTest.testedAt,
  );
  await stop(restarted.child);
  const file = join(dir, "sync.settings.json");
  writeFileSync(
    file,
    JSON.stringify({ global, projects: { [project]: target } }),
  );
  const locked = await replica(4395, "east", east.cookies, file);
  const fixed = (state) => {
    const entry = state.targets.find((item) => item.scope === scope);
    assert.equal(state.locked, true);
    assert.equal(entry.source, "file");
    assert.equal(entry.namespace, target.namespace);
    return entry;
  };
  fixed(await (await locked.settings()).json());
  for (const action of ["save", "reset", "disable"])
    assert.equal((await locked.editSettings({ ...draft, action })).status, 409);
  const check = fixed(
    await (await locked.editSettings({ ...draft, action: "test" })).json(),
  );
  assert.ok(check.lastTest.database && check.lastTest.matchesSaved);
  await stop(locked.child);
  const unlocked = await replica(4395, "east", east.cookies);
  const kept = await (await unlocked.settings()).json();
  assert.equal(kept.locked, false);
  assert.equal(
    kept.targets.find((entry) => entry.scope === scope).namespace,
    draft.namespace,
  );
  await unlocked.editSettings({ scope, action: "reset" });
  await stop(unlocked.child);
  console.log("Settings file locks in-app sync settings");
  const restored = await replica(4395, "east", east.cookies);
  console.log(
    "In-app settings API, redacted secrets, test results and restart persistence passed",
  );
  if (process.env.LITERALO_SYNC_OUTAGE === "1") {
    container("stop");
    try {
      const latest = await waitFor(
        restored,
        (x) =>
          x.id === project &&
          x.title === "Edited in east" &&
          x.storage === "both",
      );
      assert.equal(
        await restored.save({
          ...latest,
          title: "Saved while remote is offline",
        }),
        "saved",
      );
      assert.equal(
        (
          await waitFor(
            east,
            (x) => x.title === "Saved while remote is offline",
          )
        ).storage,
        "internal",
      );
      await stop(restored.child);
      await replica(4395, "east", east.cookies);
    } finally {
      container("start");
    }
    await waitFor(
      west,
      (x) =>
        x.id === project &&
        x.title === "Saved while remote is offline" &&
        x.storage === "both",
    );
    console.log(
      "Durable outbox recovered after PostgreSQL outage and replica restart",
    );
  }
  console.log(
    "PostgreSQL and RustFS two-way sync, scoped override, lazy fetch and cache passed",
  );
} finally {
  for (const child of children) {
    await stop(child);
  }
  rmSync(dir, { recursive: true, force: true });
}
