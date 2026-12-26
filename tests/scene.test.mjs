import { expect, test } from "bun:test";
import { inkOf, touches } from "../features/workspace/web/drawing/drawing.ts";
import { Scene } from "../features/workspace/web/drawing/scene.ts";

function random(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const next = random(11);
const some = (a, b) => Math.round(a + (b - a) * next());
function line(id, size = 60) {
  const [x, y] = [some(-50, 1200), some(-50, 800)];
  let d = `M${x} ${y}`;
  for (let i = 0; i < 8; i++)
    d += ` L${x + some(-size, size)} ${y + some(-size, size)}`;
  return { id, d, color: "#17302a", width: some(1, 20), fill: 0 };
}
const filled = (count) => {
  const scene = new Scene();
  scene.load(Array.from({ length: count }, (_, i) => line(i + 1)));
  return scene;
};

test("the index finds the same shapes as looking at all of them", () => {
  const scene = filled(400);
  // One large shape, and changes in between.
  scene.commit([{ after: line(scene.nextId(), 4000) }]);
  for (let i = 0; i < 300; i++) {
    const before = scene.all()[some(0, scene.size - 1)];
    const after = next() < 0.3 ? undefined : line(before.id);
    scene.commit([{ before, after }]);
    if (next() < 0.3) scene.undo();
    const box = {
      x: some(-100, 1200),
      y: some(-100, 800),
      width: some(0, 300),
      height: some(0, 300),
    };
    const plain = scene.all().filter((shape) => {
      const ink = inkOf(shape);
      return (
        ink.x <= box.x + box.width &&
        box.x <= ink.x + ink.width &&
        ink.y <= box.y + box.height &&
        box.y <= ink.y + ink.height
      );
    });
    expect(scene.within(box)).toEqual(plain);
    const point = { x: box.x, y: box.y };
    expect(scene.at(point, 6)).toEqual(
      scene.all().findLast((shape) => touches(shape, point, 6)),
    );
  }
});
test("undo and redo lead through the same states", () => {
  const scene = filled(20);
  const states = [scene.all()];
  for (let i = 0; i < 50; i++) {
    const before = scene.all()[some(0, scene.size - 1)];
    scene.commit([{ before }, { after: line(scene.nextId()) }]);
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
});
test("only a filled figure is touched inside", () => {
  const box = { ...line(1), d: "M0 0 L100 0 L100 100 L0 100 Z", width: 4 };
  const middle = { x: 50, y: 50 };
  expect(touches(box, middle, 5)).toBeFalse();
  expect(touches({ ...box, fill: 0.2 }, middle, 5)).toBeTrue();
  expect(touches(box, { x: 50, y: 4 }, 5)).toBeTrue();
  expect(touches({ ...box, fill: 1 }, { x: 150, y: 50 }, 5)).toBeFalse();
});
test("the cost of a step does not grow with the drawing", () => {
  const scene = filled(20_000);
  const time = (run, times = 1000) => {
    const start = performance.now();
    for (let i = 0; i < times; i++) run();
    return (performance.now() - start) / times;
  };
  const search = time(() =>
    scene.at({ x: some(0, 1200), y: some(0, 800) }, 12),
  );
  const step = time(() => scene.commit([{ after: line(scene.nextId()) }]));
  const undo = time(() => scene.undo(), 500);
  if (process.env.REPORT) console.log({ search, step, undo });
  // Generous, so a busy computer does not fail it. A frame has 16 ms.
  expect(search).toBeLessThan(4);
  expect(step).toBeLessThan(1);
  expect(undo).toBeLessThan(1);
});
