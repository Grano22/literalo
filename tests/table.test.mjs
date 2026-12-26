import { expect, test } from "bun:test";
import {
  addColumns,
  addRows,
  dropColumns,
  dropRows,
  moveColumns,
  moveRows,
  setCells,
  sortRows,
} from "../features/workspace/web/drawing/table/change.ts";
import { Editor } from "../features/workspace/web/drawing/editor.ts";
import {
  isTable,
  readTable,
  toMarkdown,
  toTabs,
} from "../features/workspace/web/drawing/table/files.ts";
import { gripsOf } from "../features/workspace/web/drawing/table/grips.ts";
import {
  layoutOf,
  settled,
  sized,
} from "../features/workspace/web/drawing/table/layout.ts";
import {
  fillOf,
  strokesOf,
} from "../features/workspace/web/drawing/table/look.ts";
import { geometryOf } from "../features/workspace/web/drawing/pieces.ts";
import { fromSvg, toSvg } from "../features/workspace/web/drawing/svg.ts";
import { View } from "../features/workspace/web/drawing/view.ts";
import { cellOf } from "../packages/shared/table.ts";

const row = (cells, more) => ({ cells, ...more });
const table = (more) =>
  settled({
    ...{ type: "table", id: 1, z: 1, x: 0, y: 0, width: 1, height: 1 },
    ...{ size: 16, head: true },
    columns: [{ width: 100 }, { width: 120 }, { width: 80 }],
    rows: [
      row(["Name", "Job", "Age"]),
      row(["Ada", "Math", "36"]),
      row(["Lin", "Music", "9"]),
      row(["Bo", "Maps", "28"]),
    ],
    ...more,
  });
const column = (x, i = 0) => x.rows.map((r) => cellOf(r, i).text).join(" ");
const lines = (x) => x.rows.flatMap((r, i) => (r.rule ? i : []));

test("rows and columns move, while headers and totals stay", () => {
  const one = table();
  expect(column(moveRows(one, 1, 1, 4))).toBe("Name Lin Bo Ada");
  expect(column(moveRows(one, 2, 3, 0))).toBe("Name Lin Bo Ada");
  expect(moveRows(one, 0, 0, 3)).toBe(one);
  const total = table({ foot: true });
  expect(column(moveRows(total, 1, 1, 4))).toBe("Name Lin Ada Bo");
  expect(moveRows(total, 3, 3, 1)).toBe(total);
  const moved = moveColumns(one, 0, 0, 2);
  expect(column(moved, 1)).toBe("Name Ada Lin Bo");
  expect(moved.columns.map((x) => x.width)).toEqual([120, 100, 80]);
  const side = table({ side: true });
  expect(moveColumns(side, 0, 0, 2)).toBe(side);
  expect(column(moveColumns(side, 2, 2, 0), 1)).toBe("Age 36 9 28");
  // What was there before is never changed.
  expect(column(one)).toBe("Name Ada Lin Bo");
});
test("strong lines stay between their groups", () => {
  const rows = ["Name", "A", "B", "C", "D"].map((x) => row([x]));
  rows[2].rule = true;
  const one = table({ rows });
  const moved = (from, at) => {
    const next = moveRows(one, from, from, at);
    return column(next) + " " + lines(next);
  };
  // The second one goes to the end, and the line stays after the first.
  expect(moved(2, 5)).toBe("Name A C D B 1");
  expect(moved(1, 3)).toBe("Name B A C D 2");
  expect(moved(3, 1)).toBe("Name C A B D 3");
  expect(moved(4, 3)).toBe("Name A B D C 2");
  expect(lines(dropRows(one, 2, 2))).toEqual([1]);
  const sorted = sortRows(one, 0, true);
  expect(column(sorted) + " " + lines(sorted)).toBe("Name B A D C 2");
});
test("rows are sorted by numbers and words, within their part", () => {
  expect(column(sortRows(table(), 2, false), 2)).toBe("Age 9 28 36");
  expect(column(sortRows(table(), 0, true))).toBe("Name Lin Bo Ada");
  const parts = table({
    rows: ["N", "b", "a", "", "T", "d", "c"].map((x) =>
      row([x], x === "T" ? { section: true } : {}),
    ),
  });
  // Empty ones are last.
  expect(column(sortRows(parts, 0, false))).toBe("N a b  T c d");
  const same = sortRows(table(), 0, false);
  expect(sortRows(same, 0, false)).toBe(same);
});
test("rows and columns are added and removed, but never the last one", () => {
  const one = addRows(table({ foot: true }), 9, [row(["New"])]);
  expect(column(one)).toBe("Name Ada Lin New Bo");
  const wide = addColumns(one, 1);
  expect(wide.columns.map((x) => x.width)).toEqual([100, 100, 120, 80]);
  expect(column(wide, 2)).toBe("Job Math Music  Maps");
  expect(column(dropColumns(wide, 0, 1))).toBe("Job Math Music  Maps");
  expect(dropColumns(one, 0, 2)).toBe(one);
  expect(dropRows(one, 0, 4)).toBe(one);
  const titled = addRows(one, 1, [row(["Now"], { section: true })]);
  expect(cellOf(addColumns(titled, 0).rows[1], 0).text).toBe("Now");
});
test("a changed cell leaves all other rows as they are", () => {
  const one = table();
  const area = { top: 1, bottom: 1, left: 1, right: 1 };
  const next = setCells(one, area, (cell) => ({ ...cell, bold: true }));
  expect(next.rows[1].cells).toEqual([
    "Ada",
    { text: "Math", bold: true },
    "36",
  ]);
  expect(next.rows[2]).toBe(one.rows[2]);
  const plain = setCells(next, area, ({ text }) => ({ text }));
  expect(plain.rows[1].cells[1]).toBe("Math");
  expect(setCells(one, area, (cell) => ({ ...cell }))).toBe(one);
});
test("rows are as high as their text, and corners make all larger", () => {
  const one = table();
  const long = settled({
    ...one,
    rows: [...one.rows, row(["Many words that need more than one line"])],
  });
  expect(long.height - one.height).toBeGreaterThan(one.height / 4);
  const large = sized(one, 2);
  expect(large.width).toBe(one.width * 2);
  expect(large.height).toBeCloseTo(one.height * 2);
});
test("odd and even rows are counted from every separator on", () => {
  const rows = ["N", "a", "b", "T", "c", "d"].map((x) =>
    row([x], x === "T" ? { section: true } : {}),
  );
  const band = "#fff1a1";
  const colored = (banded) => {
    const one = table({ rows, banded, band });
    return rows.flatMap((_, i) => (fillOf(one, i, 0) === band ? i : []));
  };
  expect(colored("odd")).toEqual([1, 4]);
  expect(colored("even")).toEqual([2, 5]);
  expect(colored(undefined)).toEqual([]);
  // A color of its own is stronger than the band.
  const own = table({ banded: "odd", band });
  own.rows[1] = row([{ text: "Ada", fill: "#b3263f" }], { fill: "#1f5fbf" });
  expect(fillOf(own, 1, 0)).toBe("#b3263f");
  expect(fillOf(own, 1, 1)).toBe("#1f5fbf");
});
test("lines stop at titles that go across the table", () => {
  const rows = [row(["a"]), row(["T"], { section: true }), row(["b"])];
  const one = table({ rows, head: undefined, lines: "columns" });
  const all = { top: 0, bottom: 2, left: 0, right: 2 };
  const found = strokesOf(one, layoutOf(one), all);
  expect(found.length).toBe(4);
  const { ys } = layoutOf(one);
  expect(found[0].to[1]).toBe(ys[1]);
  expect(found[1].from[1]).toBe(ys[2]);
  // A strong one has another color where the header is as dark as itself.
  const head = table({ lines: "none" });
  head.columns[0] = { width: 100, rule: true };
  const [up, down] = strokesOf(head, layoutOf(head), all);
  expect(up.to[1]).toBe(layoutOf(head).ys[1]);
  expect(up.color).not.toBe(down.color);
});
test("cells come from spreadsheets, CSV and Markdown, and go back", () => {
  const cells = [
    ["Name", "Note"],
    ["Ada", 'says "hi",\nthen goes'],
    ["Lin", "a | b"],
  ];
  const tabs = toTabs(cells);
  expect(isTable(tabs)).toBe(true);
  expect(readTable(tabs).rows).toEqual(cells);
  const csv = 'Name,Note\nAda,"one, two"\nLin,three';
  expect(readTable(csv).rows[1]).toEqual(["Ada", "one, two"]);
  const one = table({
    columns: [{ width: 9 }, { width: 9, align: "right" }],
    rows: cells.map((x) => row(x)),
  });
  const text = toMarkdown(one);
  expect(text).toContain("| --- | --: |");
  expect(isTable(text)).toBe(true);
  expect(readTable(text)).toEqual({ rows: cells, head: true });
  // Lists, sentences and code are no tables.
  expect(isTable("one\ntwo")).toBe(false);
  expect(isTable("if (a) {\n\tb()\n}")).toBe(false);
  expect(isTable("Yes, of course, or no")).toBe(false);
});
test("a table is saved with its picture and read again", () => {
  const one = table({ banded: "odd", round: true });
  one.rows[1] = row([{ text: "<b>&", bold: true }, "", ""]);
  const svg = toSvg({ pieces: [one] }, "People", () => geometryOf(one));
  expect(svg).toContain("&lt;b&gt;&amp;");
  expect(svg).not.toContain("<b>&");
  expect(fromSvg(svg).pieces[0]).toEqual(JSON.parse(JSON.stringify(one)));
  const broken = svg.replace(/(columns.{1,30}?width\D+)100/, "$1-1");
  expect(fromSvg(broken)).toBeUndefined();
});
test("grips say what is under the pointer", () => {
  const view = new View();
  const one = table({ foot: true });
  const { at } = gripsOf(one, view);
  const { ys } = layoutOf(one);
  const middle = (ys[1] + ys[2]) / 2;
  expect(at({ x: 50, y: -12 })).toEqual({ type: "column", index: 0 });
  expect(at({ x: 101, y: -12 })).toEqual({ type: "insert-column", index: 1 });
  expect(at({ x: -12, y: middle })).toEqual({ type: "row", index: 1 });
  expect(at({ x: -12, y: ys[2] })).toEqual({ type: "insert-row", index: 2 });
  // Nothing comes before the header.
  expect(at({ x: -12, y: 1 })).toEqual({ type: "row", index: 0 });
  expect(at({ x: 219, y: middle })).toEqual({ type: "width", index: 1 });
  expect(at({ x: 50, y: middle })).toBeUndefined();
  expect(at({ x: 310, y: middle }).type).toBe("add-column");
  view.scale = 0.1;
  expect(gripsOf(one, view)).toBeUndefined();
});

globalThis.requestAnimationFrame ??= () => 1;
globalThis.HTMLCanvasElement ??= class {};
const canvas = () => {
  const own = { width: 0, height: 0, parentElement: {} };
  return Object.assign(own, { getContext: () => ({ canvas: own }) });
};
const started = (more) => {
  const editor = new Editor(canvas(), canvas());
  editor.view.width = editor.view.height = 1000;
  editor.scene.load([table(more)]);
  editor.select([1]);
  const key = (key, more) => {
    const run = editor.table.key({ key, ...more });
    run?.();
    return !!run;
  };
  return { editor, session: editor.table, key };
};
test("cells are used with the keys of a spreadsheet", () => {
  const { editor, session, key } = started({ foot: true });
  key("Enter");
  expect(session.area).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
  key("ArrowDown");
  key("ArrowRight", { shiftKey: true });
  expect(session.area).toEqual({ top: 1, bottom: 1, left: 0, right: 1 });
  expect(session.copy()).toBe("Ada\tMath");
  key("Delete");
  expect(session.copy()).toBe("\t");
  editor.scene.undo();
  expect(session.copy()).toBe("Ada\tMath");
  key("ArrowDown", { altKey: true });
  expect(column(session.piece)).toBe("Name Lin Ada Bo");
  expect(session.area.top).toBe(2);
  // Nothing of the board is grouped or moved while cells are chosen.
  expect(key("g", { metaKey: true })).toBe(true);
  // At the end Tab adds a row above the total.
  session.pickCell({ row: 3, column: 2 });
  key("Tab");
  expect(column(session.piece)).toBe("Name Lin Ada  Bo");
  expect(session.range.to).toEqual({ row: 3, column: 0 });
});
test("typing replaces words in one step that can be undone", () => {
  const { editor, session, key } = started();
  session.pickCell({ row: 1, column: 0 });
  key("Z");
  session.type("Zoe");
  editor.wrote(1);
  expect(column(session.piece)).toBe("Name Zoe Lin Bo");
  editor.scene.undo();
  expect(column(editor.scene.get(1))).toBe("Name Ada Lin Bo");
});
test("pasted cells fill the table, and it grows for them", () => {
  const { session } = started();
  session.pickCell({ row: 3, column: 2 });
  session.paste("1\t2\n3\t4\n");
  const { piece } = session;
  expect([piece.rows.length, piece.columns.length]).toEqual([5, 4]);
  expect(column(piece, 3)).toBe("   2 4");
  // One text goes into all chosen cells.
  session.pickLine("rows", 1);
  session.paste("x");
  expect(piece).not.toBe(session.piece);
  expect(session.copy()).toBe("x\tx\tx\tx");
});
test("chosen lines are copied, and a table without lines is gone", () => {
  const { editor, session } = started({ head: undefined });
  session.pickLine("rows", 1);
  session.pickLine("rows", 2, true);
  session.duplicate();
  expect(column(session.piece)).toBe("Name Ada Lin Ada Lin Bo");
  expect([session.area.top, session.area.bottom]).toEqual([3, 4]);
  session.pickLine("columns", 0);
  session.duplicate();
  expect(column(session.piece, 1)).toBe(column(session.piece, 0));
  session.all();
  session.remove("rows");
  expect(editor.scene.get(1)).toBeUndefined();
});
