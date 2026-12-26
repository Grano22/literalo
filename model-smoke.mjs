import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { MeshoptEncoder } from "meshoptimizer";
import { boxes, glb, gltf, obj, stl } from "./tests/model-files.mjs";
import { zip } from "./tests/zip.mjs";

/** One red pixel. */
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
  "base64",
);
/** Starts on any page of the project Atlas and ends in its feature list. */
export async function checkModels(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const library = p.locator("lit-library");
  const viewer = p.locator("lit-model");
  const tool = (name) =>
    viewer.getByRole("button", { name, exact: true }).first();
  const box = (name) => viewer.getByRole("checkbox", { name, exact: true });
  const back = () =>
    p.locator(".breadcrumbs:visible").getByText("Assets").click();
  const file = (name, data) => ({
    ...{ name, mimeType: "application/octet-stream" },
    buffer: Buffer.from(data),
  });
  const open = async (title) => {
    await library.locator(".asset-card").filter({ hasText: title }).click();
    await viewer.locator(".model-ball, .viewer-note").first().waitFor();
    await viewer.getByText("Loading the model…").waitFor({ state: "detached" });
  };
  const fact = (name) =>
    viewer.locator(".viewer-facts dt", { hasText: name }).locator("+ dd");
  /** Tells one picture from another. */
  const look = async () => {
    await p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
    const picture = await viewer.locator(".model-solid").screenshot();
    return createHash("sha256").update(picture).digest("hex");
  };
  // Shaders that do not compile and refused scripts are only reported here.
  const problems = [];
  const asked = [];
  p.on("request", (request) => asked.push(request.url()));
  const listen = (message) => {
    if (["error", "warning"].includes(message.type()))
      problems.push(message.text());
  };
  p.on("console", listen);
  await MeshoptEncoder.ready;
  const mesh = boxes(3);
  const parts = gltf(mesh, { image: "../pictures/red.png" });
  parts.json.buffers[0].uri = "engine.bin";
  // Its pictures, also those with a loader of their own, are elsewhere.
  const curious = structuredClone(parts.json);
  curious.buffers[0].uri =
    "data:application/octet-stream;base64," + parts.bin.toString("base64");
  curious.images = ["/spy.ktx2", "https://spy.test/spy.png"].map((uri) => ({
    uri,
    ...(uri.endsWith("2") && { mimeType: "image/ktx2" }),
  }));
  curious.textures = [
    { extensions: { KHR_texture_basisu: { source: 0 } } },
    { source: 1 },
  ];
  curious.extensionsUsed = ["KHR_texture_basisu"];
  curious.materials[0].emissiveTexture = { index: 1 };
  await button("Project Portfolio").click();
  await button(/^View assets/)
    .click()
    .catch(() => {});
  await library.getByLabel("Files", { exact: true }).setInputFiles([
    file("engine.glb", glb(mesh, { image: png })),
    file("packed.glb", glb(mesh, { encoder: MeshoptEncoder })),
    file("cube.stl", stl(boxes(1))),
    file(
      "chair.zip",
      zip([
        { name: "source/chair.gltf", data: JSON.stringify(parts.json) },
        { name: "source/engine.bin", data: parts.bin },
        { name: "pictures/red.png", data: png },
      ]),
    ),
    file("alone.obj", obj(boxes(2), "alone.mtl")),
    file("lost.gltf", JSON.stringify(parts.json)),
    file("curious.gltf", JSON.stringify(curious)),
    file("fake.glb", "MZ"),
  ]);
  await library.getByText("fake.glb · Not supported.").waitFor();
  await button("Add to assets").click();
  await library.getByText("Added to assets: 7").waitFor();

  await open("engine");
  assert.equal(await fact("Triangles").innerText(), "72");
  assert.equal(await fact("Textures").innerText(), "1");
  const seen = new Map();
  for (const surface of [
    ...["Final picture", "Base color", "Metalness", "Roughness", "Specular"],
    ...["Normal map", "Occlusion", "Emission", "MatCap", "Vertex normals"],
    ...["UV checker", "X-ray", "Only lines"],
  ]) {
    await tool(surface).click();
    const picture = await look();
    assert.equal(await tool(surface).getAttribute("aria-pressed"), "true");
    assert.ok(!seen.has(picture), `${surface} is like ${seen.get(picture)}`);
    seen.set(picture, surface);
  }
  await tool("Final picture").click();
  /** Runs a change and checks that it can be seen. */
  const changes = async (what, change) => {
    const before = await look();
    await change();
    await p.waitForTimeout(300);
    assert.notEqual(await look(), before, what);
  };
  await changes("wireframe", () => box("Wireframe").check());
  await changes("color of the wireframe", () =>
    viewer.getByLabel("Color of the wireframe").fill("#ff3300"),
  );
  await changes("edges", () => box("Edges").check());
  await changes("normals", () => box("Normals as lines").check());
  await shot("model-lines");
  await box("Normals as lines").uncheck();
  const range = viewer.getByRole("slider", { name: /^Distance of the parts/ });
  await changes("parts apart", () => range.fill("1"));
  await viewer.getByText("Distance of the parts · 2").waitFor();
  await changes("loose parts", () =>
    box("Also separate loose parts of a mesh").check(),
  );
  await viewer.getByText("Distance of the parts · 6").waitFor();
  await changes("along one axis", () => tool("Up and down").click());
  await range.fill("0");
  await changes("orthographic", () => tool("Orthographic").click());
  await changes("one side", () => tool("From the front").click());
  await tool("Perspective").click();

  // Mouse, keyboard and the ball turn it.
  const place = await viewer.locator(".model-solid").boundingBox();
  const drag = async (x, y) => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + 60, y + 25, { steps: 4 });
    await p.mouse.up();
  };
  await changes("drag", () => drag(place.x + 100, place.y + 100));
  await changes("ball", () =>
    drag(place.x + place.width - 100, place.y + place.height - 30),
  );
  await viewer.locator(".model-solid").focus();
  await changes("arrow key", () => p.keyboard.press("ArrowLeft"));
  await changes("zoom", () => p.keyboard.press("+"));
  await tool("First person").click();
  await changes("walk", () => p.keyboard.press("w", { delay: 200 }));
  assert.ok(await tool("Orthographic").isDisabled());
  await tool("Orbit").click();
  await tool("Show all").click();
  await changes("turning", () => tool("Turn").click());
  await tool("Turn").click();

  await tool("3D + 2D").click();
  await viewer.getByRole("img", { name: "UV layout" }).waitFor();
  await viewer
    .getByRole("combobox", { name: "Texture" })
    .selectOption({ label: "UV checker" });
  await shot("model-both");
  await tool("2D").click();
  await viewer.locator(".model-solid").waitFor({ state: "hidden" });
  await tool("3D").click();
  const [picture] = await Promise.all([
    p.waitForEvent("download"),
    tool("Save picture").click(),
  ]);
  assert.equal(picture.suggestedFilename(), "engine.png");
  const size = p.viewportSize();
  await p.setViewportSize({ width: 375, height: 700 });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await shot("model-phone");
  await p.setViewportSize(size);

  // The decoders of pictures and meshes start under the security policy. What
  // they answer to a damaged file comes from inside of them.
  const answers = await p.evaluate(async () => {
    const wasm = async (name) =>
      (await fetch(`/library/decoders/${name}.wasm`)).arrayBuffer();
    const ask = (name, ...messages) =>
      new Promise((done) => {
        const worker = new Worker(`/library/decoders/${name}.js`);
        worker.onmessage = ({ data }) => done(data.type + " " + data.error);
        worker.onerror = ({ message }) => done("failed " + message);
        for (const message of messages) worker.postMessage(message);
      });
    const junk = new Uint8Array(200).buffer;
    const draco = { attributeIDs: {}, attributeTypes: {} };
    return Promise.all([
      ask(
        "basis",
        { type: "init", config: {}, transcoderBinary: await wasm("basis") },
        { type: "transcode", id: 1, buffer: junk },
      ),
      ask(
        "draco",
        {
          type: "init",
          decoderConfig: { wasmBinary: await wasm("draco") },
        },
        { type: "decode", id: 1, buffer: junk, taskConfig: draco },
      ),
    ]);
  });
  assert.match(answers[0], /^error .*Invalid texture/);
  assert.match(answers[1], /^error .*Unsupported geometry type/);
  // Both also write their answer to the console.
  assert.ok(problems.length <= 2, problems.join());
  problems.length = 0;

  // Other kinds, and models in several files.
  for (const [title, triangles, textures] of [
    ["packed", "72", "0"],
    ["cube", "12", "0"],
    ["chair", "72", "1"],
  ]) {
    await back();
    await open(title);
    assert.equal(await fact("Triangles").innerText(), triangles);
    assert.equal(await fact("Textures").innerText(), textures);
    assert.equal(
      await viewer.getByText("! Missing or unreadable files").count(),
      0,
    );
  }
  assert.deepEqual(problems, []);
  await back();
  await open("alone");
  await viewer.getByText("! Missing or unreadable files: alone.mtl").waitFor();
  await back();
  await open("lost");
  await viewer.getByText("The model needs these files: engine.bin").waitFor();
  await back();
  await open("curious");
  await viewer.getByText(/unreadable files: .*spy\.png/).waitFor();
  await viewer.getByText(/unreadable files: .*spy\.ktx2/).waitFor();
  assert.ok(!asked.some((x) => x.includes("spy") && !x.startsWith("blob:")));
  p.off("console", listen);
  await button("Features").click();
}
