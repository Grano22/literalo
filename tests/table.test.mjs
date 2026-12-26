import { expect, test } from "bun:test";
import {
  addColumns,
  addRows,
  dropColumns,
  dropRows,
  moveColumns,
  moveRows,
  merge,
  mergeProblem,
  setCells,
  sortRows,
  split,
  tidy,
  wholeArea,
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
  fontsOf,
  layoutOf,
  lookAt,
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
import {
  cellOf,
  isTitle,
  spansOf,
  wordsOfTable,
} from "../packages/shared/table.ts";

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
      row([x], x === "T" ? { sub: true } : {}),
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
  const titled = addRows(one, 1, [
    row([{ text: "Now", across: 3 }], { sub: true }),
  ]);
  // A title stays in the first cell, and across the whole table.
  for (const at of [0, 1, 3])
    expect(cellOf(addColumns(titled, at).rows[1], 0)).toEqual({
      ...{ text: "Now", across: 4 },
    });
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
    row([x], x === "T" ? { sub: true } : {}),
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
  const rows = [
    row(["a"]),
    row([{ text: "T", across: 3 }], { sub: true }),
    row(["b"]),
  ];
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
const cell = (text, more) => ({ text, ...more });
const area = (top, bottom, left, right) => ({ top, bottom, left, right });
const sizes = (x) =>
  spansOf(x).list.map((s) => [s.row, s.column, s.down, s.across].join());
test("cells are merged with all their words, and split again", () => {
  const one = merge(table(), area(1, 2, 0, 1));
  expect(cellOf(one.rows[1], 0)).toEqual({
    ...{ text: "Ada Math\nLin Music", across: 2, down: 2 },
  });
  expect(sizes(one)).toEqual(["1,0,2,2"]);
  expect(one.rows[2].cells).toEqual(["", "", "9"]);
  // It has the room of all its rows, and only grows when that is too little.
  expect(settled(one).height).toBe(table().height);
  const more = setCells(one, area(1, 1, 0, 0), (x) => ({
    ...x,
    text: "One\nTwo\nThree\nFour\nFive",
  }));
  const [low, high] = [layoutOf(one).ys, layoutOf(more).ys];
  expect(high[2]).toBe(low[2]);
  expect(high[3]).toBeGreaterThan(low[3]);
  expect(split(one, area(2, 2, 1, 1)).rows[1].cells[0]).toBe(
    "Ada Math\nLin Music",
  );
  expect(wholeArea(one, area(2, 3, 1, 2))).toEqual(area(1, 3, 0, 2));
});
test("only cells of one kind are merged, and subheaders in even groups", () => {
  const rows = [
    row(["Name", "A", "B", "C", "D"]),
    row(["", "2026", "", "2027", ""], { sub: true }),
    row(["Ada"]),
    row(["Total"]),
  ];
  const columns = Array.from({ length: 5 }, () => ({ width: 90 }));
  const one = table({ rows, columns, side: true, foot: true });
  const problem = (...x) => mergeProblem(one, area(...x));
  expect(problem(0, 1, 0, 0)).toEqual({ type: "rows" });
  expect(problem(1, 2, 0, 0)).toEqual({ type: "rows" });
  expect(problem(2, 3, 0, 0)).toEqual({ type: "rows" });
  expect(problem(0, 0, 1, 3)).toBeUndefined();
  expect(problem(1, 1, 1, 2)).toBeUndefined();
  expect(problem(1, 1, 3, 4)).toBeUndefined();
  expect(problem(1, 1, 0, 4)).toBeUndefined();
  const uneven = { type: "groups", sizes: [2, 4] };
  for (const [from, to] of [
    [2, 3],
    [1, 3],
    [0, 1],
  ])
    expect(problem(1, 1, from, to)).toEqual(uneven);
  // Without a header at the side five columns have no even groups.
  const plain = { ...one, side: undefined };
  expect(mergeProblem(plain, area(1, 1, 0, 1)).sizes).toEqual([]);
});
test("merged cells follow when rows and columns change", () => {
  const one = merge(
    table({ rows: ["Name", "A", "B", "C", "D"].map((x) => row([x, x])) }),
    area(2, 3, 0, 0),
  );
  const words = (x) => cellOf(x.rows[spansOf(x).list[0]?.row ?? 2], 0).text;
  // Taking a row away makes them smaller, and the words stay.
  const less = tidy(dropRows(one, 2, 2));
  expect(sizes(less)).toEqual([]);
  expect(cellOf(less.rows[2], 0).text).toBe("B\nC");
  expect(sizes(addRows(one, 3, [row([])]))).toEqual(["2,0,3,1"]);
  expect(sizes(addRows(one, 2, [row([])]))).toEqual(["3,0,2,1"]);
  // Rows go around, and the place in the middle does not exist.
  const passed = tidy(moveRows(one, 1, 1, 3));
  expect(sizes(passed)).toHaveLength(1);
  expect(words(passed)).toBe("B\nC");
  // Within the cell the order changes, and leaving makes it smaller.
  const turned = tidy(moveRows(one, 2, 2, 4));
  expect(sizes(turned)).toEqual(["2,0,2,1"]);
  expect(words(turned)).toBe("B\nC");
  expect(column(turned, 1)).toBe("Name A C B D");
  expect(sizes(tidy(moveRows(one, 3, 3, 5)))).toEqual([]);
  // Sorting keeps the rows of a merged cell together.
  const sorted = tidy(sortRows(one, 1, true));
  expect(column(sorted, 1)).toBe("Name D B C A");
  expect(sizes(sorted)).toEqual(["2,0,2,1"]);
  // A subheader between them ends the cell.
  const parted = tidy(addRows(one, 3, [row([], { sub: true })]));
  expect(sizes(parted)).toEqual([]);
});
test("columns move under a title and within its groups", () => {
  const rows = [
    row(["A", "B", "C", "D"]),
    row([cell("Two", { across: 2 }), "", cell("More", { across: 2 }), ""], {
      sub: true,
    }),
    row(["a", "b", "c", "d"]),
  ];
  const columns = Array.from({ length: 4 }, () => ({ width: 90 }));
  const one = table({ rows, columns });
  const words = (x, i = 1) => x.rows[i].cells.map((c) => c.text ?? c).join();
  const turned = tidy(moveColumns(one, 0, 0, 2));
  expect(words(turned, 2)).toBe("b,a,c,d");
  expect(words(turned)).toBe("Two,,More,");
  expect(sizes(turned)).toEqual(["1,0,1,2", "1,2,1,2"]);
  const both = tidy(moveColumns(one, 0, 1, 4));
  expect(words(both)).toBe("More,,Two,");
  expect(sizes(both)).toHaveLength(2);
  const wide = tidy(dropColumns(one, 0, 0));
  expect(words(wide)).toBe("Two,More,");
  const full = merge(one, area(1, 1, 0, 3));
  expect(sizes(tidy(moveColumns(full, 0, 0, 3)))).toEqual(["1,0,1,4"]);
});
test("whatever is done, no words are lost and nothing overlaps", () => {
  let seed = 7;
  const pick = (count) => {
    seed = (seed * 48271) % 2147483647;
    return seed % count;
  };
  for (let round = 0; round < 60; round++) {
    let one = table({
      side: round % 2 ? true : undefined,
      foot: round % 3 ? true : undefined,
      columns: Array.from({ length: 5 }, () => ({ width: 90 })),
      rows: Array.from({ length: 9 }, (_, i) =>
        row(
          Array.from({ length: 5 }, (_, j) => `w${i}x${j}`),
          i === 4 ? { sub: true } : {},
        ),
      ),
    });
    const all = (x) =>
      wordsOfTable(x).join(" ").split(/\s+/).filter(Boolean).sort().join();
    const before = all(one);
    for (let i = 0; i < 25; i++) {
      const [r, c] = [one.rows.length, one.columns.length];
      const [a, b] = [pick(r), pick(c)];
      const run = [
        () => {
          const [low, end] = [a + pick(3), b + pick(3)];
          const x = area(a, Math.min(r - 1, low), b, Math.min(c - 1, end));
          const chosen = wholeArea(one, x);
          return mergeProblem(one, chosen) ? one : merge(one, chosen);
        },
        () => moveRows(one, a, Math.min(r - 1, a + pick(2)), pick(r + 1)),
        () => moveColumns(one, b, Math.min(c - 1, b + pick(2)), pick(c + 1)),
        () => sortRows(one, b, !!pick(2)),
        () => addRows(one, a, [row([])]),
        () => (c < 9 ? addColumns(one, b, 1) : one),
        () => split(one, area(a, a, b, b)),
      ][pick(7)];
      one = settled(tidy(run()));
      expect(all(one)).toBe(before);
      expect(tidy(one)).toBe(one);
      expect(one.rows.every((x) => x.cells.length <= one.columns.length)).toBe(
        true,
      );
    }
  }
});
test("tables of the first version keep their titles across the table", () => {
  const old = table();
  old.rows = [row(["Name"]), row(["Now"], { section: true }), row(["Ada"])];
  const svg = toSvg({ pieces: [old] }, "Old", () => geometryOf(old));
  const [read] = fromSvg(svg).pieces;
  expect(read.rows[1].sub).toBe(true);
  expect(isTitle(read, 1)).toBe(true);
  expect(tidy(read).rows[1].cells[0]).toEqual({ text: "Now", across: 3 });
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
test("a merged cell is one cell for keys and the pointer", () => {
  const { session, key } = started();
  const refused = [];
  session.refused = (x) => refused.push(x.type);
  session.pickCell({ row: 1, column: 0 });
  key("ArrowRight", { shiftKey: true });
  key("ArrowDown", { shiftKey: true });
  key("m", { altKey: true });
  expect(sizes(session.piece)).toEqual(["1,0,2,2"]);
  expect(session.single && session.merged).toBe(true);
  key("ArrowRight");
  expect(session.range.to).toEqual({ row: 1, column: 2 });
  key("ArrowLeft");
  expect(session.range.to).toEqual({ row: 1, column: 0 });
  key("ArrowDown");
  expect(session.range.to).toEqual({ row: 3, column: 0 });
  key("Tab", { shiftKey: true });
  // Row 2 has only one cell of its own.
  expect(session.range.to).toEqual({ row: 2, column: 2 });
  key("Tab", { shiftKey: true });
  expect(session.range.to).toEqual({ row: 1, column: 2 });
  // A row that is taken away makes the cell smaller.
  session.pickLine("rows", 1);
  key("Delete");
  expect(sizes(session.piece)).toEqual(["1,0,1,2"]);
  expect(cellOf(session.piece.rows[1], 0).text).toBe("Ada Math\nLin Music");
  session.pickCell({ row: 1, column: 1 });
  key("m", { altKey: true });
  expect(sizes(session.piece)).toEqual([]);
  session.pickLine("columns", 0);
  key("m", { altKey: true });
  expect(refused).toEqual(["rows"]);
});
test("letters go into the first cell of a chosen row", () => {
  const { session, key } = started();
  session.pickLine("rows", 2);
  key("t");
  expect(session.writing).toEqual({ row: 2, column: 0 });
  expect(column(session.piece)).toBe("Name Ada t Bo");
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

const long = "Everything that people have to know about whales";
const text = (more) => table({ columns: [{ width: 130 }], ...more });
const words = (x, at = 0) => layoutOf(x).text[at][0];
test("long text is wrapped, broken, trimmed, cut or made smaller", () => {
  const of = (way) => text({ rows: [row([long])], ...(way && { long: way }) });
  const high = (way) => of(way).height;
  expect(words(of()).join(" ")).toBe(long);
  const broken = words(of("break"));
  expect(broken.join("").replaceAll(" ", "")).toBe(long.replaceAll(" ", ""));
  expect(broken.length).toBeLessThanOrEqual(words(of()).length);
  expect(words(of("trim"))).toHaveLength(1);
  expect(words(of("trim"))[0]).toEndWith("…");
  const [cut] = words(of("cut"));
  expect(long.startsWith(cut) && cut.length < long.length).toBe(true);
  expect(high("trim")).toBeLessThan(high());
  const { sizes } = layoutOf(of("shrink"));
  expect(sizes[0][0]).toBeWithin(16 * 0.39, 16);
  // Whatever is shown, all words stay in the table.
  expect(wordsOfTable(of("trim"))).toEqual([long]);
  // Text that fits is left alone, also with lines of its own.
  for (const way of ["trim", "cut", "shrink", "break"]) {
    const fits = text({ rows: [row(["Ada"]), row(["a\nb"])], long: way });
    expect(words(fits)).toEqual(["Ada"]);
    expect(words(fits, 1).join(" ")).toBe("a b");
    expect(layoutOf(fits).sizes[0][0]).toBe(16);
  }
  // A sign of two parts is never halved.
  const signs = text({ rows: [row(["🐳".repeat(40)])], long: "cut" });
  expect(words(signs)[0].isWellFormed()).toBe(true);
});
test("trimmed text uses the height that is there", () => {
  const trim = (cells, more) =>
    table({ long: "trim", head: undefined, rows: [row(cells, more)] });
  expect(words(trim([long], { height: 60 }))).toHaveLength(2);
  const beside = trim([long, { text: long, long: "wrap" }]);
  const [first, second] = layoutOf(beside).text[0];
  expect(first.length).toBeLessThanOrEqual(second.length);
  expect(first.length).toBeGreaterThan(1);
  // Merged cells have the height of all their rows.
  const merged = table({
    ...{ long: "trim", head: undefined },
    rows: [row([{ text: long, down: 2 }]), row([], { height: 80 })],
  });
  expect(words(merged).length).toBeGreaterThan(2);
  expect(merged.height).toBe(layoutOf(merged).ys[1] + 80);
});
test("cells follow their column and the table until they are set", () => {
  const x = table({
    ...{ bold: true, align: "right", font: "Lora", long: "trim" },
    ...{ letterColor: "#111111", vertical: "top" },
    columns: [
      { width: 90 },
      { width: 90, align: "center", bold: false, color: "#aa0000", size: 20 },
    ],
    rows: [
      row([{ text: "a", bold: false }, "b"]),
      row(["c", "d"]),
      row(["e", { text: "f", bold: true, font: "Standard", long: "wrap" }]),
    ],
  });
  expect(lookAt(x, 0, 0)).toMatchObject({ bold: false, align: "right" });
  // The color of a column is not for its header, which may be dark.
  expect(lookAt(x, 0, 1)).toMatchObject({ bold: true, color: undefined });
  expect(lookAt(x, 1, 0)).toMatchObject({ bold: true, size: 16, long: "trim" });
  expect(lookAt(x, 1, 1)).toMatchObject({
    ...{ bold: false, align: "center", color: "#aa0000", size: 20 },
    ...{ font: "Lora", vertical: "top" },
  });
  expect(lookAt(x, 2, 1)).toMatchObject({ bold: true, long: "wrap" });
  expect(fontsOf(x).toSorted()).toEqual(["Lora", "Standard"]);
  const all = sized(x, 2);
  expect(all.columns[1].size).toBe(40);
});
test("text is set for cells, rows, columns and the table", () => {
  const { editor, session, key } = started();
  const cell = (r, c) => cellOf(session.piece.rows[r], c);
  session.pickCell({ row: 0, column: 0 });
  // The header is bold by itself, so it is switched off.
  key("b", { metaKey: true });
  expect(cell(0, 0).bold).toBe(false);
  key("u", { metaKey: true });
  expect(session.text.shown).toMatchObject({ underline: true, bold: false });
  session.pickLine("rows", 2);
  session.style({ long: "cut", vertical: "bottom" });
  expect(cell(2, 2)).toEqual({ text: "9", long: "cut", vertical: "bottom" });
  session.pickLine("columns", 2);
  session.style({ long: "trim", align: "right" });
  expect(session.piece.columns[2]).toMatchObject({ long: "trim" });
  // What was set for its cells before does not stay in the way.
  expect(cell(2, 2)).toEqual({ text: "9", vertical: "bottom" });
  session.insert("above");
  expect(lookAt(session.piece, 1, 2)).toMatchObject({ align: "right" });
  editor.scene.undo();
  session.pickLine("rows", 2);
  session.resetText();
  expect(session.piece.rows[2].cells[0]).toBe("Lin");
  expect(session.text.own).toEqual({});
  session.setText({ color: "#aa0000" });
  session.setText({ bold: true, long: "shrink" });
  session.setText({ bold: false, size: undefined });
  expect(session.piece).toMatchObject({ letterColor: "#aa0000", size: 16 });
  expect(session.piece.long).toBe("shrink");
  expect("bold" in session.piece).toBe(false);
});
test("all of a trimmed text is there while it is written", () => {
  const { session } = started({ long: "trim" });
  session.pickCell({ row: 1, column: 0 });
  session.write({ row: 1, column: 0 });
  expect(session.field().paper).toBe(false);
  session.type(long);
  const { paper, text, height } = session.field();
  expect([paper, text]).toEqual([true, long]);
  expect(height).toBeGreaterThan(40);
});
test("text settings are saved with the picture", () => {
  const one = table({
    ...{ long: "trim", strike: true },
    rows: [
      row(["Name", "Job", "Age"]),
      row([
        { text: long, underline: true, font: "Lora", size: 24, bold: false },
        { text: "x", strike: false, vertical: "top", color: "#aa0000" },
      ]),
    ],
  });
  const svg = toSvg({ pieces: [one] }, "People", () => geometryOf(one));
  expect(svg).toContain('text-decoration="underline line-through"');
  expect(svg).toContain('font-size="24"');
  expect(svg).toContain("…");
  expect(fromSvg(svg).pieces[0]).toEqual(JSON.parse(JSON.stringify(one)));
});
