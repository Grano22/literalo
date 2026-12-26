// What agents read of a board, from files the designer wrote.
import { describe, expect, test } from "bun:test";
import {
  countsOf,
  objectsOf,
  piecesOf,
  rowsOf,
} from "../features/mcp/server/board.ts";
import { toSvg } from "../features/workspace/web/drawing/svg.ts";
import { resolve } from "../features/workspace/web/drawing/pieces.ts";

const record = "7f3c1d52-9f0e-4a53-8b53-0d5f0f7f2a11";
const note = (id, x, y, text) => ({
  ...{ type: "note", id, z: id, x, y, width: 100, height: 100 },
  ...{ fill: "#ffe08a", text },
});
const link = (id, from, to, heads, text) => ({
  ...{ type: "link", id, z: id, color: "#17302a", stroke: 2, heads, text },
  route: "straight",
  from: { x: 0, y: 0, piece: from },
  to: { x: 9, y: 9, piece: to },
});
const frame = (id, x, y, width, height, text) => ({
  ...{ type: "frame", id, z: id, x, y, width, height, text },
});
const pieces = [
  frame(1, 0, 0, 1000, 600, "Release"),
  frame(2, 500, 50, 400, 400, "Risks"),
  note(3, 200, 60, "Second"),
  note(4, 50, 40, "First\nin two lines"),
  note(5, 550, 100, "Too late"),
  {
    ...{ type: "card", id: 6, z: 6, x: 50, y: 300, width: 200, height: 150 },
    ...{ kind: "task", fill: "#ffffff", text: "Write the text", record },
    ...{
      status: "Draft",
      assignee: "Ada",
      tags: ["big one"],
      to: "2027-01-02",
    },
    labels: [{ text: "Bug", color: "red" }],
    body: "With\nexamples",
  },
  {
    ...{ type: "shape", id: 7, z: 7, x: 2000, y: 0, width: 90, height: 90 },
    ...{ figure: "Basic/Diamond", color: "#17302a", stroke: 2, size: 20 },
    text: "Ready?",
  },
  {
    ...{ type: "mind", id: 8, z: 8, x: 0, y: 2000, width: 400, height: 300 },
    ...{ structure: "right", theme: "meadow" },
    topics: [
      { id: 1, text: "Plan" },
      { id: 2, parent: 1, text: "Build", assignee: "Ada" },
      { id: 3, parent: 2, text: "Server" },
      { id: 4, parent: 3, text: "Database", fill: "#ffffff", note: "Fast" },
    ],
  },
  link(9, 7, 3, [true, false], "yes"),
  link(10, 7, 8, [false, false]),
];
const file = (pieces, hash) => {
  const find = (id) => pieces.find((x) => x.id === id);
  const svg = toSvg({ pieces }, "Board", (id) => resolve(find(id), find));
  return piecesOf(hash, new TextEncoder().encode(svg));
};
const board = file(pieces, "board");

describe("boards for agents", () => {
  test("reads frames, notes, cards, maps and connections in order", () => {
    expect(rowsOf(board, {}).join("\n")).toBe(`## Frame 1. “Release”
- 4. note “First / in two lines”
- 3. note “Second”
- 6. card task “Write the text” (Draft) [Bug] #big-one ..2027-01-02 @Ada [record ${record}]
  | With / examples

## Frame 2. “Risks” in frame 1
- 5. note “Too late”

## Outside of frames
- 7. Diamond “Ready?”
- 8. mind map “Plan”
  - 1. Plan
    - 2. Build @Ada
      - 3. Server
        … 1 more below

## Connections
- 3. “Second” → 7. “Ready?”: yes
- 7. “Ready?” — 8. “Plan”`);
  });
  test("gives only what was asked for", () => {
    const rows = (ask) => rowsOf(board, ask);
    expect(rows({ frame: 2 })).toEqual([
      "## Frame 2. “Risks” in frame 1",
      "- 5. note “Too late”",
    ]);
    // What lies in a frame of the frame belongs to it too.
    expect(objectsOf(board, { frame: 1, types: ["note"] })).toHaveLength(3);
    expect(rows({ map: 8, topic: 3 })).toEqual([
      "- 3. Server",
      "  - 4. Database",
      "    | Fast",
    ]);
    expect(rows({ map: 8, query: "data" })).toEqual([
      "- 4. Database (in Plan › Build › Server)",
    ]);
    expect(
      rows({ query: "ada" }).filter((x) => /^- [68]/.test(x)),
    ).toHaveLength(2);
    expect(countsOf(board)).toEqual({
      ...{ frame: 2, note: 3, card: 1, shape: 1, mind: 1, link: 2 },
    });
  });
  test("labels and authors are read and searched", () => {
    const labels = [{ text: "Too risky", color: "red" }];
    const sorted = file(
      [
        { ...note(1, 0, 0, "Ship"), labels, author: "Ann Lee", signed: true },
        note(2, 300, 0, "Wait"),
      ],
      "labels",
    );
    const ship = "- 1. note “Ship” [Too risky] (by Ann Lee)";
    expect(rowsOf(sorted, {})).toEqual([ship, "- 2. note “Wait”"]);
    for (const query of ["risky", "ann"])
      expect(rowsOf(sorted, { query })).toEqual([ship]);
    expect(objectsOf(sorted, { query: "ann" })).toEqual([
      {
        ...{ id: 1, type: "note", kind: "note", text: "Ship" },
        ...{ labels: ["Too risky"], author: "Ann Lee" },
      },
    ]);
  });
  test("tables are read as rows, large ones only in part", () => {
    const rows = [
      { cells: ["Name", { text: "Cost", bold: true }] },
      { cells: ["Now"], section: true },
      { cells: [{ text: "a | b", fill: "#fff1a1" }] },
      ...Array.from({ length: 30 }, (_, i) => ({
        cells: ["Row " + i, "" + i],
      })),
    ];
    const table = {
      ...{ type: "table", id: 1, z: 1, x: 0, y: 0, width: 200, height: 900 },
      ...{ size: 16, head: true, rows },
      columns: [{ width: 100 }, { width: 100 }],
    };
    const read = file([table, note(2, 500, 0, "Beside")], "tables");
    const all = rowsOf(read, {}).map((x) => x.trim());
    expect(all.slice(0, 6)).toEqual([
      "- 1. table 33×2",
      "| Name | Cost |",
      "| --- | --- |",
      "| — Now —",
      "| a \\| b |  |",
      "| Row 0 | 0 |",
    ]);
    expect(all.at(-2)).toBe("(12 more rows, ask with map 1 to read all)");
    expect(rowsOf(read, { map: 1 })).toHaveLength(34);
    expect(rowsOf(read, { map: 1, query: "row 7" })).toEqual([
      "| Name | Cost |",
      "| --- | --- |",
      "| Row 7 | 7 |",
    ]);
    // A search finds the table by its cells.
    expect(rowsOf(read, { query: "row 29" })[0]).toBe("- 1. table 33×2");
    const [one] = objectsOf(read, { types: ["table"] });
    expect(one.columns).toEqual(["Name", "Cost"]);
    expect(one.rows.slice(0, 2)).toEqual([{ title: "Now" }, ["a | b", ""]]);
    expect(one.moreRows).toBe(12);
    expect(objectsOf(read, { map: 1 })[1]).toEqual({
      ...{ row: 3, cells: ["a | b", ""] },
    });
  });
  test("merged cells of a table are told", () => {
    const table = {
      ...{ type: "table", id: 1, z: 1, x: 0, y: 0, width: 200, height: 900 },
      ...{ size: 16, head: true },
      columns: [{ width: 100 }, { width: 100 }],
      rows: [
        { cells: ["Team", "Who"] },
        { cells: [{ text: "Web", down: 2 }, "Ada"] },
        { cells: ["", "Lin"] },
      ],
    };
    const read = file([table], "merged");
    expect(rowsOf(read, {}).at(-1).trim()).toBe(
      "(one cell: rows 2–3, column 1)",
    );
    const [one] = objectsOf(read, {});
    expect(one.merged).toEqual([{ row: 2, column: 1, rows: 2, columns: 1 }]);
    expect(objectsOf(read, { map: 1 })[0]).toEqual({
      ...{ row: 2, cells: ["Web", "Ada"] },
      merged: [{ column: 1, rows: 2, columns: 1 }],
    });
  });
  test("gives objects without their looks", () => {
    const objects = objectsOf(board, {});
    expect(objects).toHaveLength(10);
    expect(JSON.stringify(objects)).not.toMatch(/#[0-9a-f]{6}|"width"/);
    expect(objects.find((x) => x.id === 9)).toMatchObject({ from: 3, to: 7 });
    expect(objectsOf(board, { map: 8, topic: 4 })).toEqual([
      { id: 4, parent: 3, text: "Database", note: "Fast" },
    ]);
    const [placed] = objectsOf(board, { types: ["shape"], places: true });
    expect(placed).toMatchObject({ x: 2000, y: 0, width: 90, height: 90 });
  });
  test("other and broken files are no boards", () => {
    const bytes = (text) => new TextEncoder().encode(text);
    const meta = (text) =>
      `<svg><metadata id="literalo-drawing">${text}</metadata></svg>`;
    for (const text of ["<svg></svg>", meta("{"), meta("[]"), meta("{}")])
      expect(piecesOf(text, bytes(text))).toBeUndefined();
  });
});
