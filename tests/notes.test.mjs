import { expect, test } from "bun:test";
import {
  left,
  takeOff,
  under,
} from "../features/workspace/web/drawing/pads.ts";
import { fold, lifted } from "../features/workspace/web/drawing/peel.ts";
import {
  board,
  geometryOf,
  lettersAt,
} from "../features/workspace/web/drawing/pieces.ts";
import { guess, split } from "../features/workspace/web/drawing/split.ts";
import { faceOf } from "../features/workspace/web/drawing/text.ts";

const lists = {
  lines: ["Milk\r\nBread\n  Eggs  \n", ["Milk", "Bread", "Eggs"]],
  blank: [
    "One\nstill one\n\nTwo\n \n\nThree",
    ["One\nstill one", "Two", "Three"],
  ],
  bullets: [
    "- First\n  goes on\n* Second\n• Third\n1. Fourth\n2) Fifth\n- [ ] Sixth\n- [x] Seventh",
    [
      "First\ngoes on",
      "Second",
      "Third",
      "Fourth",
      "Fifth",
      "Sixth",
      "Seventh",
    ],
  ],
  commas: ["red, green; blue,,", ["red", "green", "blue"]],
  tabs: ["a\tb\nc\t\td", ["a", "b", "c", "d"]],
};
test("copied text becomes notes, and its separator is guessed", () => {
  for (const [by, [text, notes]] of Object.entries(lists)) {
    expect(split(text, by)).toEqual(notes);
    expect(guess(text)).toBe(by);
  }
  expect(guess("A sentence, with one comma.")).toBe("lines");
  // Words with signs inside, negative numbers and years are no entries.
  expect(split("-5 degrees\n2024 was good\nwell-known", "bullets")).toEqual([
    "-5 degrees",
    "2024 was good",
    "well-known",
  ]);
});
test("an own separator is taken as it is written", () => {
  expect(split("a---b--- c", "own", "---")).toEqual(["a", "b", "c"]);
  expect(split("a.b|c", "own", ".")).toEqual(["a", "b|c"]);
  expect(split("a\n\nb\tc", "own", "\\n\\n")).toEqual(["a", "b\tc"]);
  expect(split("a, b", "own", "")).toEqual(["a, b"]);
  expect(split("  \n ", "lines")).toEqual([]);
});

const pad = board.parse([
  {
    type: "pad",
    id: 1,
    z: 1,
    x: 10,
    y: 20,
    width: 180,
    height: 180,
    fill: "#fff1a1",
    font: "Kalam",
    text: "A",
    notes: ["B", ""],
  },
])[0];
test("a stack gives its notes in order and ends", () => {
  const texts = [];
  let rest = pad;
  for (let id = 2; rest; id++) {
    expect(left(rest)).toBe(4 - texts.length - 1);
    const taken = takeOff(rest, id, id);
    board.parse([taken.note, ...(taken.rest ? [taken.rest] : [])]);
    expect(taken.note).toMatchObject({
      type: "note",
      id,
      x: 10,
      font: "Kalam",
    });
    texts.push(taken.note.text);
    rest = taken.rest;
  }
  expect(texts).toEqual(["A", "B", undefined]);
  expect(pad.notes).toEqual(["B", ""]);
  const endless = { ...pad, notes: [], endless: true };
  expect(under(endless)).toMatchObject({ endless: true, notes: [] });
  expect(under(endless).text).toBeUndefined();
  expect(left(endless)).toBe(Infinity);
});

const area = (points) =>
  Math.abs(
    points.reduce((sum, a, i) => {
      const b = points[(i + 1) % points.length];
      return sum + a.x * b.y - b.x * a.y;
    }, 0) / 2,
  );
test("a folded sheet keeps its paper", () => {
  const size = { width: 180, height: 120 };
  for (const grip of [
    { x: 170, y: 100 },
    { x: 12, y: 60 },
  ])
    for (let angle = 0; angle < 360; angle += 15)
      for (const far of [3, 40, 100, 900]) {
        const radians = (angle * Math.PI) / 180;
        const by = { x: far * Math.cos(radians), y: far * Math.sin(radians) };
        const { corner, to } = lifted(size, grip, by);
        expect(corner.x).toBe(grip.x > 90 ? 180 : 0);
        // The corner always goes up and over the sheet, never beyond the glue.
        expect(to.y).toBeLessThanOrEqual(corner.y);
        expect(Math.hypot(to.x - corner.x, to.y - corner.y)).toBeLessThan(181);
        const folded = fold(size.width, size.height, corner, to);
        if (!folded) continue;
        const { flat, flap } = folded;
        expect(area(flat) + area(flap)).toBeCloseTo(180 * 120, 3);
        const near = Math.min(
          ...flap.map(({ x, y }) => Math.hypot(x - to.x, y - to.y)),
        );
        expect(near).toBeLessThan(0.001);
      }
  expect(fold(10, 10, { x: 0, y: 10 }, { x: 0, y: 10 })).toBeUndefined();
});
test("letters are named as CSS does, and unknown fonts are replaced", () => {
  const face = { font: "Patrick Hand", bold: true, italic: true };
  expect(faceOf(face, 20)).toBe("italic 700 20px 'Patrick Hand', cursive");
  expect(faceOf({ font: 'x"; url(evil)' }, 8)).toBe(
    "8px system-ui, sans-serif",
  );
  const geometry = { text: ["A"], size: 20, closed: true };
  expect(lettersAt(pad, geometry)).toMatchObject({ align: "center", x: 90 });
  expect(lettersAt({ ...pad, align: "right" }, geometry).x).toBeCloseTo(
    167.4,
    5,
  );
});
test("text of a box is in the middle, at the top or at the bottom", () => {
  const note = {
    ...{ type: "note", id: 1, z: 1, x: 0, y: 0, width: 200, height: 200 },
    ...{ fill: "#ffe08a", text: "Hi", size: 20 },
  };
  const at = (more) => {
    const piece = { ...note, ...more };
    return Math.round(lettersAt(piece, geometryOf(piece)).middle);
  };
  expect(at({})).toBe(100);
  expect(at({ vertical: "middle" })).toBe(100);
  expect(at({ vertical: "top" })).toBe(27);
  expect(at({ vertical: "bottom" })).toBe(174);
  // Text that is too high for its box keeps the middle.
  const long = Array(12).fill("line").join("\n");
  expect(at({ vertical: "top", text: long })).toBe(100);
  const diamond = { type: "shape", figure: "Shapes/Diamond", vertical: "top" };
  const look = { color: "#17302a", stroke: 2 };
  expect(at({ ...diamond, ...look })).toBeGreaterThan(27);
  expect(board.safeParse([{ ...note, vertical: "top" }]).success).toBe(true);
});
