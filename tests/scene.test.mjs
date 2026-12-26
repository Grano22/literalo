import { expect, test } from "bun:test";
import {
  inkOf,
  shifted,
  toWorld,
  touches,
} from "../features/workspace/web/drawing/pieces.ts";
import { Scene } from "../features/workspace/web/drawing/scene.ts";
import { Snap } from "../features/workspace/web/drawing/snap.ts";
import { scaled, turned } from "../features/workspace/web/drawing/tools.ts";
import { View } from "../features/workspace/web/drawing/view.ts";

function random(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const next = random(11);
const some = (a, b) => Math.round(a + (b - a) * next());
const look = { color: "#17302a", stroke: 3 };
function shape(id, size = 60) {
  const names = ["Rectangle", "Ellipse", "Diamond", "Star"];
  return {
    ...{ type: "shape", id, z: some(-5, 5), ...look, size: 20 },
    ...{ x: some(-50, 1200), y: some(-50, 800) },
    ...{ width: some(8, size), height: some(8, size) },
    figure: "Shapes/" + names[some(0, 3)],
    ...(next() < 0.4 && { angle: some(1, 359) }),
    ...(next() < 0.5 && { fill: "#bfe0ff" }),
  };
}
const link = (id, from, to, route = "straight") => ({
  ...{ type: "link", id, z: id, ...look, route, heads: [false, true] },
  from: { x: 0, y: 0, piece: from },
  to: { x: 0, y: 0, piece: to },
});
const filled = (count) => {
  const scene = new Scene();
  scene.load(Array.from({ length: count }, (_, i) => shape(i + 1)));
  return scene;
};
const meet = (a, b) =>
  a.x <= b.x + b.width &&
  b.x <= a.x + a.width &&
  a.y <= b.y + b.height &&
  b.y <= a.y + a.height;

test("the index finds the same pieces as looking at all of them", () => {
  const scene = filled(400);
  // One large piece, links, and changes in between.
  scene.commit([shape(scene.nextId(), 4000)]);
  scene.commit([...Array(40)].map((_, i) => link(500 + i, i + 1, i + 60)));
  for (let i = 0; i < 300; i++) {
    const piece = scene.all()[some(0, scene.size - 1)];
    if (next() < 0.2) scene.commit([], [piece.id]);
    else if (piece.type === "shape") scene.commit([shape(piece.id)]);
    if (next() < 0.3) scene.undo();
    const box = {
      ...{ x: some(-100, 1200), y: some(-100, 800) },
      ...{ width: some(0, 300), height: some(0, 300) },
    };
    const ink = (x) => inkOf(x, scene.geometry(x.id));
    expect(scene.within(box)).toEqual(
      scene.all().filter((x) => meet(ink(x), box)),
    );
    const point = { x: box.x, y: box.y };
    const top = scene
      .all()
      .findLast((x) => touches(x, scene.geometry(x.id), point, 6) === 2);
    if (top) expect(scene.at(point, 6)).toEqual(top);
  }
});
test("undo and redo lead through the same states", () => {
  const scene = filled(20);
  const states = [scene.all()];
  for (let i = 0; i < 50; i++) {
    const { id } = scene.all()[some(0, scene.size - 1)];
    // Many small changes, as while dragging, are one step.
    const piece = shape(scene.nextId());
    for (let k = 0; k < 5; k++) scene.live([shifted(piece, k, k)], [id]);
    scene.settle();
    states.push(scene.all());
  }
  for (const state of states.slice(0, -1).reverse()) {
    scene.undo();
    expect(scene.all()).toEqual(state);
  }
  expect(scene.canUndo).toBeFalse();
  for (const state of states.slice(1)) {
    scene.redo();
    expect(scene.all()).toEqual(state);
  }
  expect(scene.canRedo).toBeFalse();
  scene.live([shape(1)], [2]);
  scene.cancel();
  expect(scene.all()).toEqual(states.at(-1));
});
test("the empty inside gives way to what lies in it", () => {
  const scene = new Scene();
  const box = (id, x, size, more) => ({
    ...{ type: "shape", id, z: id, ...look, size: 20, ...more },
    ...{ x, y: x, width: size, height: size, figure: "Shapes/Rectangle" },
  });
  scene.load([
    box(1, 40, 20, { fill: "#bfe0ff" }),
    box(2, 20, 60),
    box(3, 0, 100),
  ]);
  const at = (x, y) => scene.at({ x, y }, 3)?.id;
  expect(at(50, 50)).toBe(1);
  expect(at(30, 30)).toBe(2);
  expect(at(10, 10)).toBe(3);
  expect(at(100, 50)).toBe(3);
  expect(at(130, 50)).toBeUndefined();
  // The lid of a cylinder is a part of it.
  const figure = "Shapes/Cylinder";
  scene.load([{ ...box(4, 0, 100, { fill: "#bfe0ff" }), figure }]);
  for (const y of [8, 20, 50, 90]) expect(at(50, y)).toBe(4);
});
test("links follow what they hold on to, also through undo", () => {
  const scene = new Scene();
  const at = (id, x, y) => ({
    ...{ type: "note", id, z: id, x, y, width: 100, height: 100 },
    fill: "#fff1a1",
  });
  for (const route of ["straight", "curved", "elbow"]) {
    scene.load([at(1, 0, 0), at(2, 400, 0), link(3, 1, 2, route)]);
    const ends = () => scene.geometry(3).ends.map(({ x, y }) => [x, y]);
    expect(ends()).toEqual([
      [100, 50],
      [400, 50],
    ]);
    scene.commit([at(2, 0, 400)]);
    expect(ends()).toEqual([
      [50, 100],
      [50, 400],
    ]);
    expect(scene.within({ x: 200, y: 40, width: 20, height: 20 })).toEqual([]);
    scene.undo();
    expect(ends()[1]).toEqual([400, 50]);
    // Turned pieces are met at their real border.
    scene.commit([{ ...at(2, 400, 0), angle: 45 }]);
    if (route === "straight")
      expect(ends()[1][0]).toBeCloseTo(450 - 50 * Math.SQRT2, 3);
  }
});
test("links in right angles go around their pieces", () => {
  const scene = new Scene();
  for (let i = 0; i < 200; i++) {
    const at = (id, x, y) => ({
      ...{ type: "note", id, z: id, x, y, fill: "#fff1a1" },
      ...{ width: some(60, 160), height: some(60, 160) },
    });
    const pieces = [
      at(1, 0, 0),
      at(2, some(200, 700) * (next() < 0.5 ? -1 : 1), some(-600, 600)),
    ];
    scene.load([...pieces, link(3, 1, 2, "elbow")]);
    const [way] = scene.geometry(3).lines;
    for (let k = 1; k < way.length; k++) {
      const [a, b] = [way[k - 1], way[k]];
      expect(Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeLessThan(
        0.2,
      );
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      for (const { x, y, width, height } of pieces)
        expect(
          middle.x > x + 1 &&
            middle.x < x + width - 1 &&
            middle.y > y + 1 &&
            middle.y < y + height - 1,
        ).toBeFalse();
    }
  }
});
test("turning and scaling keep pieces together", () => {
  const piece = shape(1);
  const around = { x: 300, y: 200 };
  let now = piece;
  for (let i = 0; i < 4; i++) now = turned(now, around, 90);
  expect(now.x).toBeCloseTo(piece.x, 3);
  expect(now.angle ?? 0).toBeCloseTo(piece.angle ?? 0, 1);
  const twice = scaled(piece, around, 2);
  const [a, b] = [piece, twice].map((x) => toWorld(x, { x: 0, y: 0 }));
  expect(b.x - around.x).toBeCloseTo((a.x - around.x) * 2, 3);
  expect(b.y - around.y).toBeCloseTo((a.y - around.y) * 2, 3);
});
test("zooming keeps the place under the pointer", () => {
  const view = Object.assign(new View(), { x: -40, y: 25 });
  const pointer = { x: 310, y: 120 };
  const place = view.toWorld(pointer);
  for (const scale of [0.3, 4, 100, 0.0001]) {
    view.zoom(scale, pointer);
    expect(view.toWorld(pointer).x).toBeCloseTo(place.x, 6);
    expect(view.toWorld(pointer).y).toBeCloseTo(place.y, 6);
  }
});
test("a moving box snaps to edges, centers and the grid", () => {
  const box = (x, y) => ({ x, y, width: 100, height: 50 });
  const snap = new Snap([box(0, 0), box(300, 200)]);
  expect(snap.move(box(4, 100), 7).x).toBe(-4);
  expect(snap.move(box(203, 90), 7)).toMatchObject({ x: -3, y: 0 });
  expect(snap.move(box(150, 100), 7).guides).toEqual([]);
  const grid = new Snap([], 20);
  expect(grid.move(box(33, 47), 7)).toMatchObject({ x: 7, y: -7 });
});
test("the cost of a step does not grow with the board", () => {
  const scene = new Scene();
  scene.load(Array.from({ length: 20_000 }, (_, i) => shape(i + 1)));
  const time = (run, times = 1000) => {
    const start = performance.now();
    for (let i = 0; i < times; i++) run();
    return (performance.now() - start) / times;
  };
  const search = time(() =>
    scene.at({ x: some(0, 1200), y: some(0, 800) }, 12),
  );
  const step = time(() => scene.commit([shape(scene.nextId())]));
  const undo = time(() => scene.undo(), 500);
  if (process.env.REPORT) console.log({ search, step, undo });
  // Generous, so a busy computer does not fail it. A frame has 16 ms.
  expect(search).toBeLessThan(8);
  expect(step).toBeLessThan(2);
  expect(undo).toBeLessThan(2);
});
