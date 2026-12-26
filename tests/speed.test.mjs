// Fails when the work behind a board becomes slower than allowed. The page
// itself is measured by speed.mjs.
import { edges, looseParts } from "../features/workspace/web/models/geometry";
import { expect, test } from "bun:test";
import {
  layoutOf,
  settled,
  spotOf,
} from "../features/workspace/web/drawing/mind/layout.ts";
import {
  add,
  patch,
  removed,
} from "../features/workspace/web/drawing/mind/change.ts";
import { mindMarkup } from "../features/workspace/web/drawing/mind/markup.ts";
import {
  setCells,
  tidy,
} from "../features/workspace/web/drawing/table/change.ts";
import { settled as laid } from "../features/workspace/web/drawing/table/layout.ts";
import { paintTable } from "../features/workspace/web/drawing/table/painter.ts";
import { piecesOf, rowsOf } from "../features/mcp/server/board.ts";
import { toSvg } from "../features/workspace/web/drawing/svg.ts";
import { geometryOf } from "../features/workspace/web/drawing/pieces.ts";
import { Editor } from "../features/workspace/web/drawing/editor.ts";
import { Scene } from "../features/workspace/web/drawing/scene.ts";

const median = (run, times = 25) => {
  const all = Array.from({ length: times }, (_, i) => {
    const start = performance.now();
    run(i);
    return performance.now() - start;
  });
  return all.sort((a, b) => a - b)[times >> 1];
};
/** The same work everywhere tells how fast this computer is. */
const pace = median(() => {
  const words = new Map();
  for (let i = 0; i < 60_000; i++) words.set("w" + (i % 7000), i);
});
const factor = Math.max(1, pace / 4);
/** Limits are milliseconds, far enough from the usual to never fail by chance. */
const within = (name, limit, run, times) =>
  test(`${name} within ${limit} ms`, () => {
    median(run, 5);
    // Another try, because a computer has other work too.
    const took = Math.min(
      ...Array.from({ length: 3 }, () => median(run, times)),
    );
    expect(took).toBeLessThan(limit * factor);
  });

const topics = [{ id: 1, text: "Big" }];
const grow = (parent, [count, ...deeper]) => {
  for (let i = 0; i < count; i++) {
    const id = topics.length + 1;
    topics.push({ id, parent, text: "Topic number " + id });
    if (deeper.length) grow(id, deeper);
  }
};
grow(1, [40, 10, 9]);
const last = topics.length;
const look = { structure: "balanced", theme: "meadow", topics };
let map = settled({ ...look, x: 0, y: 0, width: 1, height: 1 });

within("4041 topics: a letter", 3, (i) => {
  map = settled(patch(map, [last], { text: "Words " + i }), map);
});
within("4041 topics: a new topic", 5, () => {
  map = settled(add(map, { parent: last }, { text: "New" }).map, map);
});
within("4041 topics: a topic less", 5, () => {
  map = settled(removed(map, [map.topics.at(-1).id]), map);
});
within(
  "4041 topics: another theme",
  40,
  (i) => layoutOf({ ...map, theme: ["ember", "plum", "meadow"][i % 3] }),
  7,
);
within(
  "4041 topics: another arrangement",
  40,
  (i) => layoutOf({ ...map, structure: ["right", "down", "balanced"][i % 3] }),
  7,
);
within("4041 topics: what is under the pointer", 0.1, (i) =>
  spotOf(layoutOf(map), { x: i * 31, y: i * 977 }),
);
test("a map with 5000 topics can be saved", () => {
  const full = [...topics];
  while (full.length < 5000)
    full.push({ id: full.length + 1, parent: 1, text: "One more topic" });
  const all = { ...look, topics: full, theme: "ember" };
  const size = mindMarkup(all, new Map()).length + JSON.stringify(all).length;
  expect(size).toBeLessThan(2 * 1024 * 1024);
});

const drawn = { ...map, type: "mind", id: 1, z: 1 };
const svg = toSvg({ pieces: [drawn] }, "Large", () => geometryOf(drawn));
const file = new TextEncoder().encode(svg);
within(
  "4041 topics: read for an agent",
  25,
  (i) => {
    rowsOf(piecesOf("file " + i, file), {});
  },
  7,
);
within("4041 topics: ask again for a part", 5, () => {
  rowsOf(piecesOf("file 6", file), { map: 1, query: "number 77" });
});

let table = laid({
  ...{ type: "table", id: 1, z: 1, x: 0, y: 0, width: 1, height: 1 },
  ...{ size: 16, head: true, banded: "odd" },
  columns: Array.from({ length: 12 }, () => ({ width: 140 })),
  rows: Array.from({ length: 1000 }, (_, row) => ({
    cells: Array.from({ length: 12 }, (_, i) => `Cell ${i} of row ${row}`),
  })),
});
within("12,000 cells: a letter", 2, (i) => {
  const area = { top: 500, bottom: 500, left: 5, right: 5 };
  const cell = (cell) => ({ ...cell, text: "Words " + i });
  table = laid(setCells(table, area, cell));
});
const merged = laid({
  ...table,
  rows: table.rows.map((row, i) =>
    i % 4 === 1
      ? {
          cells: [
            { text: "Two rows", down: 2, across: 3 },
            ...row.cells.slice(1),
          ],
        }
      : row,
  ),
});
let joined = laid(tidy(merged));
within("12,000 cells, 250 merged: a letter", 5, (i) => {
  const area = { top: 501, bottom: 501, left: 0, right: 0 };
  const cell = (cell) => ({ ...cell, text: "Words " + i });
  joined = laid(tidy(setCells(joined, area, cell)));
});
within(
  "12,000 cells: a column gets wider",
  40,
  (i) => {
    const [first, ...rest] = table.columns;
    laid({ ...table, columns: [{ ...first, width: 150 + i }, ...rest] });
  },
  7,
);
const story = "Words that are much longer than the cell they are in. ";
let styled = laid({
  ...{ ...table, long: "trim", underline: true },
  columns: table.columns.map((x, i) => ({
    ...x,
    long: ["trim", "cut", "shrink", "break"][i % 4],
  })),
  rows: table.rows.map(({ cells }, row) => ({
    cells: cells.map((_, i) => ({
      ...{ text: story.repeat(3) + row, size: 12 + (i % 3) * 4 },
      align: "center",
    })),
  })),
});
within("12,000 long cells, each with a look: a letter", 5, (i) => {
  const area = { top: 500, bottom: 500, left: 5, right: 5 };
  const cell = (cell) => ({ ...cell, text: story + i });
  styled = laid(setCells(styled, area, cell));
});
// Only what can be seen is painted, however many rows there are.
const paper = new Proxy({}, { get: () => () => {}, set: () => true });
within("12,000 cells: paint what is seen", 3, (i) =>
  paintTable(paper, table, { x: 0, y: i * 500, width: 1500, height: 900 }, 1),
);
within("12,000 long cells, each with a look: paint what is seen", 4, (i) =>
  paintTable(paper, styled, { x: 0, y: i * 500, width: 1500, height: 900 }, 1),
);

const scene = new Scene();
scene.load(
  Array.from({ length: 10_000 }, (_, i) => ({
    type: "shape",
    figure: "rectangle",
    id: i + 1,
    z: i + 1,
    x: (i % 100) * 180,
    y: Math.floor(i / 100) * 120,
    width: 140,
    height: 80,
    angle: 0,
    color: "#17302a",
    stroke: 2,
    text: "Box " + i,
  })),
);
within("10,000 objects: what is under the pointer", 0.1, (i) =>
  scene.at({ x: i * 700 + 5, y: i * 400 + 5 }, 8),
);
within("10,000 objects: move one", 0.5, (i) => {
  scene.live([{ ...scene.get(5000), x: i * 3 }]);
});
within("10,000 objects: undo", 8, () => {
  scene.commit([{ ...scene.get(5000), y: scene.get(5000).y + 1 }]);
  scene.undo();
});

// The editor only needs a canvas to paint on, which nobody looks at here.
globalThis.requestAnimationFrame ??= () => 1;
globalThis.HTMLCanvasElement ??= class {};
const canvas = () => {
  const own = { width: 0, height: 0, parentElement: {} };
  return Object.assign(own, { getContext: () => ({ canvas: own }) });
};
const editor = new Editor(canvas(), canvas());
editor.view.width = editor.view.height = 1000;
editor.scene.load(
  Array.from({ length: 4000 }, (_, i) => ({
    ...{ type: "note", id: i + 1, z: i + 1, width: 180, height: 180 },
    ...{ x: (i % 60) * 200 + ((i * 7) % 40), y: Math.floor(i / 60) * 200 },
    ...{ fill: "#fff1a1", text: "Note " + i, author: "Person " + (i % 9) },
    labels: [{ text: "Label " + (i % 5), color: "red" }],
  })),
);
within(
  "4000 notes: cluster them",
  90,
  (i) => {
    editor.selectAll();
    editor.cluster(i % 2 ? "author" : "label", [], (key) => key);
  },
  5,
);
within("4000 notes: a reaction more", 6, (i) => {
  const all = Array.from({ length: 4000 }, (_, id) => [
    id + 1,
    [{ emoji: "👍", names: ["Ann"], mine: id === i }],
  ]);
  editor.scene.react(new Map(all));
});

// Nearly a million triangles, which a worker takes apart for the 3D view.
const wide = 700;
const field = new Float32Array(wide * wide * 3);
const faces = new Uint32Array((wide - 1) ** 2 * 6);
for (let i = 0, at = 0; i < wide * wide; i++) {
  const [x, y] = [i % wide, Math.floor(i / wide)];
  field.set([x, y, Math.sin(x / 9) * Math.cos(y / 7) * 5], i * 3);
  if (x === wide - 1 || y === wide - 1) continue;
  faces.set([i, i + 1, i + wide, i + 1, i + wide + 1, i + wide], at);
  at += 6;
}
const model = { position: field, index: faces };
within("977,000 triangles: loose parts", 200, () => looseParts(model, 400), 3);
within("977,000 triangles: edges", 500, () => edges(model, 25), 3);
