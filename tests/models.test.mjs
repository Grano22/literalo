import { expect, test } from "bun:test";
import {
  assetType,
  isModel,
  modelType,
  partSize,
  partsOf,
} from "../packages/shared/files";
import {
  findFile,
  isOneModel,
  openArchive,
  openModel,
} from "../features/workspace/web/models/files";
import {
  edges,
  looseParts,
  weld,
} from "../features/workspace/web/models/geometry";
import { boxes, glb, obj, stl } from "./model-files.mjs";
import { zip } from "./zip.mjs";

const text = (x) => new TextEncoder().encode(x);
const archive = (files) => {
  const bytes = new Uint8Array(zip(files));
  return bytes.buffer;
};

test("corners at one place are the same one", () => {
  const same = weld(boxes(2));
  expect(new Set(same).size).toBe(16);
  // Zero has two spellings.
  expect([
    ...weld({ position: new Float32Array([0, 0, 0, -0, 0, -0]) }),
  ]).toEqual([0, 0]);
});
test("loose parts are found, large ones first", () => {
  const mesh = boxes(3);
  const { count, of } = looseParts(mesh, 100);
  expect(count).toBe(3);
  expect(of.length).toBe(36);
  expect(new Set(of.slice(0, 12)).size).toBe(1);
  expect(of[0]).not.toBe(of[12]);
  // One side less makes the first box the smallest.
  const smaller = { ...mesh, index: mesh.index.slice(6) };
  expect(looseParts(smaller, 100).of[0]).toBe(2);
  const together = looseParts(mesh, 2);
  expect(together.count).toBe(2);
  expect(new Set(together.of).size).toBe(2);
});
test("edges leave out the diagonals of flat sides", () => {
  expect(edges(boxes(1), 25).length).toBe(12 * 6);
  expect(edges(boxes(1), 91).length).toBe(0);
  const open = { ...boxes(1), index: boxes(1).index.slice(6) };
  expect(edges(open, 91).length).toBe(4 * 6);
  // Without an index each triangle has its own corners.
  const { position, index } = boxes(1);
  const own = Float32Array.from(
    [...index].flatMap((x) => [...position.slice(x * 3, x * 3 + 3)]),
  );
  expect(edges({ position: own }, 25).length).toBe(12 * 6);
});
test("the type comes from the content and the ending", () => {
  expect(assetType("a.bin", glb(boxes(1)))).toBe("model/gltf-binary");
  expect(assetType("a.obj", obj(boxes(1)))).toBe("model/obj");
  expect(assetType("a.STL", stl(boxes(1)))).toBe("model/stl");
  expect(modelType("a.ply", text("ply\nformat ascii 1.0"))).toBe("model/ply");
  expect(modelType("a.dae", text('<?xml version="1.0"?><COLLADA>'))).toBe(
    "model/vnd.collada+xml",
  );
  expect(modelType("a.3mf", new Uint8Array(archive([])))).toBeUndefined();
  expect(
    modelType("a.3mf", new Uint8Array(archive([{ name: "a", data: "b" }]))),
  ).toBe("model/3mf");
  for (const [name, content] of [
    ["a.glb", "no model"],
    ["a.gltf", "<html>"],
    ["a.obj", "<script>alert(1)</script>"],
    ["a.stl", "MZ"],
    ["a.fbx", "MZ"],
    ["constructor", "x"],
    ["a.constructor", "x"],
  ])
    expect(modelType(name, text(content))).toBeUndefined();
  expect(isModel("image/png")).toBe(false);
  expect(partsOf(partSize)).toBe(1);
  expect(partsOf(partSize + 1)).toBe(2);
});
test("an archive is one model only with nothing else in it", async () => {
  const data = obj(boxes(1));
  const one = await openArchive(
    archive([
      { name: "chair/textures/wood.png", data: "x" },
      { name: "chair/chair.obj", data },
      { name: "chair/chair.mtl", data: "newmtl Paint" },
    ]),
  );
  expect(one.main.path).toBe("chair/chair.obj");
  expect(isOneModel(one)).toBe(true);
  // glTF is better than the same model as OBJ, but then both are kept.
  const two = await openArchive(
    archive([
      { name: "a.obj", data },
      { name: "a.glb", data: glb(boxes(1)) },
    ]),
  );
  expect(two.main.path).toBe("a.glb");
  expect(isOneModel(two)).toBe(false);
  expect(
    await openArchive(archive([{ name: "a.svg", data: "<svg/>" }])),
  ).toBeUndefined();
  const alone = await openModel("a.obj", "model/obj", new Uint8Array(data));
  expect(alone.all).toEqual([alone.main]);
});
test("files are found by the names that models give", () => {
  const file = (path) => ({ path, bytes: new Uint8Array() });
  const main = file("chair/source/chair.gltf");
  const wood = file("chair/textures/Wood 1.png");
  const other = file("other/textures/Wood 1.png");
  const files = { main, all: [other, main, wood] };
  expect(findFile(files, "../textures/Wood%201.png")).toBe(wood);
  expect(findFile(files, "C:\\Users\\me\\wood 1.PNG")).toBe(other);
  expect(findFile(files, "../../../../etc/passwd")).toBeUndefined();
  expect(findFile(files, "%E0%A4%A.png")).toBeUndefined();
});
