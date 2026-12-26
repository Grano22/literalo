import { expect, test } from "bun:test";
import {
  clustersOf,
  inGrid,
  sharedWords,
} from "../features/workspace/web/drawing/arrange.ts";
import { Editor } from "../features/workspace/web/drawing/editor.ts";
import {
  board,
  geometryOf,
  lettersAt,
} from "../features/workspace/web/drawing/pieces.ts";
import { marksOf } from "../features/workspace/web/drawing/marks.ts";
import { Reactions } from "../features/workspace/web/drawing/reactions.ts";
import { toSvg, fromSvg } from "../features/workspace/web/drawing/svg.ts";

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
const like = (names, mine = false) => ({ emoji: "👍", names, mine });
const editorWith = (...pieces) => {
  const editor = new Editor(canvas(), canvas());
  editor.view.width = editor.view.height = 1000;
  editor.tool = "select";
  editor.scene.load(board.parse(pieces));
  return editor;
};
const at = (editor, id) => {
  const { x, y } = editor.scene.get(id);
  return [x, y];
};

test("a group is aligned and spaced as one object", () => {
  const editor = editorWith(
    note(1, 0, 0, { group: 9 }),
    note(2, 150, 40, { group: 9 }),
    note(3, 400, 300),
    note(4, 900, 90),
  );
  editor.select([1, 3, 4]);
  expect(editor.units().length).toBe(3);
  editor.align("top");
  expect([1, 2, 3, 4].map((id) => at(editor, id)[1])).toEqual([0, 40, 0, 0]);
  editor.distribute(true);
  // From 250 to 900 with one object of 100 between.
  expect(at(editor, 3)[0]).toBe(525);
  editor.go(true);
  editor.go(true);
  expect(at(editor, 3)).toEqual([400, 300]);
  // One object stayed where it was, and is chosen with the others.
  expect(editor.selection.size).toBe(4);
  // Alone, its members are meant.
  editor.select([1]);
  editor.align("bottom");
  expect([at(editor, 1)[1], at(editor, 2)[1]]).toEqual([40, 40]);
});
test("a frame takes along what is in it", () => {
  const frame = { id: 1, z: -1, type: "frame", width: 300, height: 300 };
  const editor = editorWith(
    { ...frame, x: 500, y: 500 },
    note(2, 600, 600),
    note(3, 0, 0),
  );
  editor.selectAll();
  expect(editor.units().length).toBe(2);
  editor.align("left");
  expect([at(editor, 1), at(editor, 2)]).toEqual([
    [0, 500],
    [100, 600],
  ]);
});
test("clusters have what they are sorted by, the largest one first", () => {
  const pieces = board.parse([
    note(1, 0, 0, { fill: "#BFE0FF", font: "Kalam", author: "Ann" }),
    note(2, 0, 0, { labels: [{ text: "Risk", color: "red" }], text: "Speed" }),
    note(3, 0, 0, { text: "Price and speed", author: "Ann" }),
    note(4, 0, 0, { author: "Bo", text: "price", fill: "#bfe0ff" }),
    note(5, 0, 0, { fill: "#bfe0ff" }),
  ]);
  const keys = (...by) =>
    clustersOf(
      pieces.map((x) => [x]),
      ...by,
    ).map(([key, units]) => [key, units.map(([x]) => x.id)]);
  expect(keys("color")).toEqual([
    ["#bfe0ff", [1, 4, 5]],
    ["#fff1a1", [2, 3]],
  ]);
  expect(keys("author")).toEqual([
    ["Ann", [1, 3]],
    ["Bo", [4]],
    ["", [2, 5]],
  ]);
  expect(keys("label")[0]).toEqual(["Risk", [2]]);
  expect(keys("font")[0]).toEqual(["Kalam", [1]]);
  // The first fragment that fits counts.
  expect(keys("words", ["Price", "speed"])).toEqual([
    ["Price", [3, 4]],
    ["speed", [2]],
    ["", [1, 5]],
  ]);
  expect(sharedWords(pieces)).toEqual(["price", "speed"]);
});
test("a grid gives every row and column the room it needs", () => {
  const boxes = [
    { width: 10, height: 10 },
    { width: 30, height: 40 },
    { width: 20, height: 5 },
  ];
  expect(inGrid(boxes, 5, 0, 5)).toEqual({
    places: [
      { x: 0, y: 0 },
      { x: 25, y: 0 },
      { x: 0, y: 45 },
    ],
    width: 55,
    height: 50,
  });
});
test("clusters lie apart in named frames, which the next ones replace", () => {
  const pieces = Array.from({ length: 12 }, (_, i) =>
    note(i + 1, (i * 37) % 300, (i * 91) % 400, {
      fill: ["#fff1a1", "#bfe0ff", "#b7ecd7"][i % 3],
      author: i % 2 ? "Ann" : "Bo",
    }),
  );
  const editor = editorWith(...pieces);
  const inFrames = () => {
    const held = editor.frames.map((frame) => editor.along([frame]).slice(1));
    // Nothing covers anything, and everything is in one frame.
    const all = held.flat();
    expect(new Set(all).size).toBe(12);
    for (const a of all)
      for (const b of all)
        if (a !== b)
          expect(Math.abs(a.x - b.x) >= 100 || Math.abs(a.y - b.y) >= 100).toBe(
            true,
          );
    return editor.frames.map((x, i) => [x.text, held[i].length]);
  };
  editor.selectAll();
  editor.cluster("color", [], (key) => "Color " + key);
  expect(inFrames().map(([, count]) => count)).toEqual([4, 4, 4]);
  // Also when the frames are chosen with everything else.
  editor.selectAll();
  editor.cluster("author", [], (key) => key);
  expect(inFrames().sort()).toEqual([
    ["Ann", 6],
    ["Bo", 6],
  ]);
  editor.go(true);
  editor.go(true);
  expect(editor.selection.size).toBe(12);
  expect(editor.scene.all().map(({ x }) => x)).toEqual(
    board.parse(pieces).map(({ x }) => x),
  );
  // A frame of a person stays.
  const { cluster: _, ...frame } = { type: "frame", text: "Mine" };
  editor.scene.commit([
    { ...frame, id: 50, z: -9, x: -50, y: -50, width: 900, height: 900 },
  ]);
  editor.select(pieces.map(({ id }) => id));
  editor.cluster("color", []);
  expect(editor.frames.map((x) => x.text)).toEqual(["Mine"]);
});
test("who adds an object is its author, also of a copy", () => {
  const editor = editorWith(note(1, 0, 0), note(2, 0, 200, { author: "Ann" }));
  editor.scene.author = "Bo";
  editor.select([2]);
  editor.nudge(5, 0);
  editor.duplicate();
  editor.scene.commit([note(9, 0, 400)]);
  expect(editor.scene.all().map((x) => x.author)).toEqual([
    undefined,
    "Ann",
    "Bo",
    "Bo",
  ]);
  editor.selectAll();
  editor.sign(true);
  editor.go(true);
  expect(editor.scene.get(9)).toMatchObject({ author: "Bo" });
  expect(editor.scene.get(9).signed).toBeUndefined();
});
test("labels lie in a note below its text, and below other objects", () => {
  const editor = editorWith(note(1, 0, 0, { text: "Hello there" }), {
    ...note(2, 0, 300),
    ...{ type: "shape", figure: "Shapes/Diamond", color: "#17302a" },
    ...{ stroke: 2, size: 20, fill: undefined },
  });
  const plain = geometryOf(editor.scene.get(1));
  const middle = lettersAt(editor.scene.get(1), plain).middle;
  editor.selectAll();
  editor.mark({ text: "Risk", color: "red" }, true);
  editor.mark({ text: "Later", color: "blue" }, true);
  const [first, second] = editor.scene.all();
  const geometry = geometryOf(first);
  expect(geometry.size).toBeLessThanOrEqual(plain.size);
  expect(lettersAt(first, geometry).middle).toBeLessThan(middle);
  const inside = marksOf(first, geometry);
  expect(inside.map((x) => x.text)).toEqual(["Risk", "Later"]);
  for (const mark of inside) {
    expect(mark.y).toBeGreaterThan(45);
    expect(mark.y + mark.height).toBeLessThanOrEqual(100);
  }
  for (const mark of marksOf(second, geometryOf(second)))
    expect(mark.y).toBeGreaterThan(100);
  // A label that is there gets its new color, and none is there twice.
  editor.mark({ text: "Risk", color: "green" }, true);
  expect(editor.scene.get(1).labels).toEqual([
    { text: "Later", color: "blue" },
    { text: "Risk", color: "green" },
  ]);
  const svg = toSvg({ pieces: editor.scene.all() }, "Plan", (id) =>
    editor.scene.geometry(id),
  );
  expect(svg.match(/>Risk</g).length).toBe(2);
  expect(fromSvg(svg).pieces).toEqual(editor.scene.all());
  editor.mark({ text: "Risk", color: "red" }, false);
  editor.mark({ text: "Later", color: "red" }, false);
  expect(editor.scene.get(1).labels).toBeUndefined();
});
test("a note keeps room for its text, however many labels it has", () => {
  const labels = Array.from({ length: 20 }, (_, i) => ({
    ...{ text: "A longer label " + i, color: "gray" },
  }));
  const [piece] = board.parse([note(1, 0, 0, { labels, text: "Words" })]);
  const marks = marksOf(piece, geometryOf(piece));
  expect(Math.min(...marks.map((x) => x.y))).toBeGreaterThan(40);
  expect(marks.at(-1).text).toMatch(/^\+\d+$/);
});

test("reactions lie below an object, and a click finds them", () => {
  const editor = editorWith(note(1, 0, 0), note(2, 0, 300));
  editor.scene.react(new Map([[1, [like(["Ann", "Bo"])]]]));
  const [mark] = editor.scene.marks(1);
  expect(mark.text).toBe("👍 2");
  expect(mark.y).toBeGreaterThan(100);
  const point = { x: mark.x + 3, y: mark.y + 3 };
  expect(editor.scene.reactionAt(point)).toEqual({ id: 1, emoji: "👍" });
  expect(editor.scene.within({ ...point, width: 1, height: 1 }).length).toBe(1);
  expect(editor.scene.canUndo).toBe(false);
  // What covers it is meant instead.
  editor.scene.commit([note(3, 0, 90)]);
  expect(editor.scene.reactionAt(point)).toBeUndefined();
  // Reactions of a deleted object never move to a new one.
  editor.scene.react(new Map([[70, [like(["Ann"])]]]));
  expect(editor.scene.marks(1)).toEqual([]);
  expect(editor.scene.nextId()).toBe(71);
});
test("reactions show at once, and wait for objects that are not saved", async () => {
  const me = { id: "me", name: "Me" };
  const ann = { id: "ann", name: "Ann" };
  let known = [{ object: 1, emoji: "👍", by: ann }];
  const sent = [];
  const problems = [];
  let answer = "";
  const reactions = new Reactions({
    known: () => known,
    me: () => me,
    changed() {},
    failed: (problem) => problems.push(problem),
    async send({ objects, emoji, on }) {
      sent.push([objects, emoji, on]);
      if (answer) return answer;
      known = known.filter(
        (x) => x.by !== me || x.emoji !== emoji || !objects.includes(x.object),
      );
      if (on)
        known.push(...objects.map((object) => ({ object, emoji, by: me })));
      return "";
    },
  });
  reactions.saved = new Set([1]);
  reactions.toggle([1, 2], "👍");
  expect(reactions.all().get(1)).toEqual([like(["Ann", "Me"], true)]);
  expect(reactions.all().get(2)).toEqual([like(["Me"], true)]);
  await reactions.send();
  expect(sent).toEqual([[[1], "👍", true]]);
  expect(reactions.waiting.map((x) => x.object)).toEqual([2]);
  expect(reactions.all().get(1)).toEqual([like(["Ann", "Me"], true)]);
  reactions.saved = new Set([1, 2]);
  await reactions.send();
  expect(reactions.waiting).toEqual([]);
  // All have it, so the next click takes it back. Ann's stays.
  reactions.toggle([1, 2], "👍");
  expect(reactions.all().get(1)).toEqual([like(["Ann"])]);
  expect(reactions.all().get(2)).toBeUndefined();
  // A click before the answer is there wins.
  reactions.toggle([1], "👍");
  await reactions.send();
  expect(known.filter((x) => x.by === me)).toEqual([
    { object: 1, emoji: "👍", by: me },
  ]);
  answer = "Offline";
  reactions.toggle([1], "👍");
  await reactions.send();
  expect(problems).toEqual(["Offline"]);
  expect(reactions.all().get(1)).toEqual([like(["Ann", "Me"], true)]);
});
