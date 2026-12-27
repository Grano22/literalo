// The steps of a presentation: what is shown, and in which order.
import { expect, test } from "bun:test";
import { Editor } from "../features/workspace/web/drawing/editor.ts";
import { board } from "../features/workspace/web/drawing/pieces.ts";
import {
  frameSteps,
  inside,
  mapSteps,
  objectSteps,
  slidesOf,
  usualOf,
} from "../features/workspace/web/drawing/steps.ts";

// The editor only needs a canvas to paint on, which nobody looks at here.
globalThis.requestAnimationFrame ??= () => 1;
globalThis.cancelAnimationFrame ??= () => {};
globalThis.HTMLCanvasElement ??= class {};
const canvas = () => {
  const own = { width: 0, height: 0, parentElement: {} };
  return Object.assign(own, { getContext: () => ({ canvas: own }) });
};
const note = (id, x, y, more) => ({
  ...{ id, z: id, x, y, width: 100, height: 100 },
  ...{ type: "note", fill: "#fff1a1", ...more },
});
const frame = (id, x, y, width, height, more) => ({
  ...{ type: "frame", id, z: id, x, y, width, height, ...more },
});
const link = (id, from, to) => ({
  ...{ type: "link", id, z: id, color: "#17302a", stroke: 2 },
  ...{ route: "straight", heads: [false, true] },
  from: { x: 0, y: 0, piece: from },
  to: { x: 9, y: 9, piece: to },
});
const editorWith = (...pieces) => {
  const editor = new Editor(canvas(), canvas());
  editor.scene.load(board.parse(pieces));
  return editor;
};
const map = {
  ...{ type: "mind", id: 30, z: 30, x: 0, y: 900, width: 400, height: 300 },
  ...{ structure: "right", theme: "meadow" },
  topics: [
    { id: 1, text: "Plan" },
    { id: 2, parent: 1, text: "Build" },
    { id: 3, parent: 2, text: "Server" },
    { id: 4, parent: 1, text: "Folded", folded: true },
    { id: 5, parent: 4, text: "Hidden" },
  ],
};
const deck = () =>
  editorWith(
    // Two frames beside each other, a third below, one inside of the first.
    frame(1, 600, 10, 500, 400),
    frame(2, 0, 0, 500, 400),
    frame(3, 0, 600, 500, 200),
    note(4, 200, 20, { locked: true }),
    note(5, 20, 20),
    note(6, 20, 200, { group: 9 }),
    note(7, 140, 200, { group: 9 }),
    link(8, 5, 4),
    note(10, 700, 100),
  );
const about = (steps) => steps.map((x) => x.about);
const ids = (set) => [...set].sort((a, b) => a - b);

test("frames are shown in reading order until somebody changes it", () => {
  const editor = deck();
  const steps = frameSteps(editor.scene.all());
  expect(about(steps)).toEqual([2, 1, 3]);
  expect(steps[0]).toMatchObject({
    slide: true,
    box: { x: 0, y: 0, width: 500, height: 400 },
  });
  editor.orderSlides([3, 2, 1]);
  editor.skipSlide(2, true);
  const after = editor.scene.all();
  expect(slidesOf(after).map((x) => x.id)).toEqual([3, 2, 1]);
  expect(about(frameSteps(after))).toEqual([3, 1]);
  // It is a part of the board, and one that is asked for is shown anyway.
  expect(board.parse(after)).toEqual(after);
  expect(about(frameSteps(after, { from: 2 }))).toEqual([3, 2, 1]);
  editor.skipSlide(2, false);
  expect("skip" in editor.scene.get(2)).toBe(false);
  // Frames that came later follow at the end.
  editor.scene.commit([frame(20, -900, -900, 100, 100)]);
  expect(slidesOf(editor.scene.all()).map((x) => x.id)).toEqual([3, 2, 1, 20]);
});
test("what is in a frame appears one by one, with its connectors", () => {
  const steps = frameSteps(deck().scene.all(), { build: true });
  expect(about(steps)).toEqual([2, 2, 2, 1, 3]);
  const [first, second, third] = steps.map((x) => x.shows);
  for (const [id, seen] of [
    [5, [true, true, true]],
    [4, [false, true, true]],
    // The connector needs both of its ends.
    [8, [false, true, true]],
    // A group is one step.
    [6, [false, false, true]],
    [7, [false, false, true]],
  ])
    expect([first, second, third].map((x) => x.has(id))).toEqual(seen);
  // A frame with one object has nothing to wait for.
  expect(steps[3].shows).toBeUndefined();
});
test("all objects are shown between two looks at the whole", () => {
  const { scene } = deck();
  const all = scene.all();
  const steps = objectSteps(all, (x) => scene.bounds(x));
  expect(about(steps)).toEqual([
    ...[undefined, 2, 5, 4, 6, 1, 10, 3, undefined],
  ]);
  const [whole, slide, , locked, group] = steps;
  expect(whole.clear).toBeUndefined();
  expect(ids(slide.clear)).toEqual([2, 4, 5, 6, 7, 8]);
  // The connector comes with the second object it holds on to.
  expect(ids(steps[2].clear)).toEqual([5]);
  expect(ids(locked.clear)).toEqual([4, 8]);
  expect(group).toMatchObject({ count: 2, box: { x: 20, width: 220 } });
});
test("only some objects are shown, or those of one frame", () => {
  const { scene } = deck();
  const all = scene.all();
  const bounds = (x) => scene.bounds(x);
  const some = objectSteps(all, bounds, [scene.get(5), scene.get(4)]);
  expect(about(some)).toEqual([undefined, 5, 4, undefined]);
  expect(ids(some[0].shows)).toEqual([4, 5, 8]);
  const one = scene.get(2);
  const own = [one, ...inside(all, one)];
  expect(about(objectSteps(all, bounds, own))).toEqual([
    ...[undefined, 2, 5, 4, 6, undefined],
  ]);
  expect(about(objectSteps(all, bounds, [scene.get(10)]))).toEqual([10]);
  expect(objectSteps(all, bounds, [])).toEqual([]);
});
test("a map goes on with its topics, also among other objects", () => {
  const [piece] = board.parse([map]);
  const steps = mapSteps(piece);
  expect(steps.map((x) => x.topic)).toEqual([undefined, 1, 2]);
  expect(ids(steps[2].light)).toEqual([2, 3]);
  const { scene } = editorWith(map, note(1, 0, 0));
  const among = objectSteps(scene.all(), (x) => scene.bounds(x));
  expect(among.map((x) => [x.about, x.topic])).toEqual([
    ...[[undefined, undefined]],
    ...[
      [1, undefined],
      [30, undefined],
      [30, 1],
      [30, 2],
    ],
    ...[[undefined, undefined]],
  ]);
});
test("the usual way depends on what is there", () => {
  expect(usualOf(board.parse([map]))).toBe("map");
  expect(usualOf(board.parse([map, note(1, 0, 0)]))).toBe("objects");
  expect(usualOf(deck().scene.all())).toBe("frames");
  const left = frame(1, 0, 0, 500, 400, { skip: true });
  expect(usualOf(board.parse([left]))).toBe("objects");
});
