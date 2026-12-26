import {
  areaAt,
  cellOf,
  isTitle,
  spansOf,
  type Area,
  type Row,
  type Span,
  type StyledCell,
  type TableData,
} from "../../../../../packages/shared/table";
import type { Box } from "../path";
import type { Of } from "../pieces";
import { lineHeight, textWidth, type Face } from "../text";
import { fold, isShort } from "./overflow";

export type Table = Of<"table">;
export type Place = { row: number; column: number };
export type TableLayout = {
  /** Where columns and rows start, and at last where the table ends. */
  xs: number[];
  ys: number[];
  /** The lines of each cell, and the size of their letters. */
  text: string[][][];
  sizes: number[][];
  /** The largest of these sizes. */
  largest: number;
};
const airOf: Record<string, number> = { compact: 0.22, airy: 0.85, usual: 0.5 };
/** The room around the text of a cell. */
export const roomOf = ({ size, density }: Table) => ({
  x: size * 0.6,
  y: size * airOf[density ?? "usual"],
});
/** Whether something is a part of the headers or of the total. */
export const isHead = ({ head }: TableData, row: number) => !!head && !row;
export const isFoot = ({ foot, rows }: TableData, row: number) =>
  !!foot && row > 0 && row === rows.length - 1;
/** Names the usual font for cells of a table that has another one. */
export const standard = "Standard";
/** Everything about text that a table, a column or a cell can set. */
export const textKeys = [
  ...(["font", "size", "color", "bold", "italic", "underline"] as const),
  ...(["strike", "align", "vertical", "long"] as const),
];
export type TextLook = Pick<StyledCell, (typeof textKeys)[number]>;
export const textLookOf = (look: TextLook) =>
  Object.fromEntries(
    textKeys.flatMap((key) =>
      look[key] === undefined ? [] : [[key, look[key]]],
    ),
  ) as TextLook;
/** What is set for the text of a whole table. */
export const tableText = ({ letterColor: color, ...table }: Table): TextLook =>
  textLookOf({ ...table, color });
/** How the text of a cell looks: as set there, for its column or the table. */
export function lookAt(table: Table, row: number, column: number) {
  const cell = cellOf(table.rows[row], column);
  const line = table.columns[column];
  const { sub } = table.rows[row];
  const strong = isHead(table, row) || isFoot(table, row) || sub;
  const side = table.side && !column;
  // A color for the column could not be read on its header.
  const dark = isHead(table, row) || sub;
  return {
    font: cell.font ?? line.font ?? table.font,
    size: cell.size ?? line.size ?? table.size,
    color: cell.color ?? (dark ? undefined : line.color),
    bold: cell.bold ?? (strong || (line.bold ?? (side || table.bold))),
    italic: cell.italic ?? line.italic ?? table.italic,
    underline: cell.underline ?? line.underline ?? table.underline,
    strike: cell.strike ?? line.strike ?? table.strike,
    align: cell.align ?? line.align ?? table.align ?? "left",
    vertical: cell.vertical ?? line.vertical ?? table.vertical ?? "middle",
    long: cell.long ?? line.long ?? table.long ?? "wrap",
  } as const;
}
export type Look = ReturnType<typeof lookAt>;
export const faceOfLook = ({ font, bold, italic }: Look): Face => ({
  ...(font && { font }),
  ...(bold && { bold: true }),
  ...(italic && { italic: true }),
});
const fontsOfRow = new WeakMap<Row, string[]>();
/** All fonts of a table, which have to be loaded and saved with it. */
export function fontsOf(table: Table) {
  const found = new Set<string>();
  if (table.font) found.add(table.font);
  for (const { font } of table.columns) if (font) found.add(font);
  for (const row of table.rows) {
    let own = fontsOfRow.get(row);
    if (!own) {
      own = row.cells.flatMap((x) =>
        typeof x !== "string" && x.font ? x.font : [],
      );
      fontsOfRow.set(row, own);
    }
    for (const font of own) found.add(font);
  }
  return [...found];
}

export type { Area };
type Laid = {
  key: string;
  text: string[][];
  sizes: number[];
  height: number;
  largest: number;
};
/** The lines of a cell, for a height that trimmed text may fill. */
function folded(
  table: Table,
  text: string,
  column: number,
  look: Look,
  height: number,
  span?: Span,
) {
  let space = -roomOf(table).x * 2;
  for (let i = 0; i < (span?.across ?? 1); i++)
    space += table.columns[column + i].width;
  const { size, long } = look;
  // A bit more, because sums of heights are not exact.
  const most = Math.max(1, Math.floor(height / (size * lineHeight) + 0.01));
  const width = Math.max(size / 2, space);
  return fold(text, width, size, faceOfLook(look), long, most);
}
/** Rows never change, so a letter in one row does not break the others again. */
const rows = new WeakMap<Row, Laid>();
function lay(table: Table, row: Row, at: number, key: string): Laid {
  const strong = isHead(table, at) || isFoot(table, at) ? "strong" : "";
  const spans = spansOf(table);
  const name = strong + spans.key(at) + key;
  const known = rows.get(row);
  if (known?.key === name) return known;
  const { size, columns } = table;
  const room = roomOf(table);
  let [tallest, largest] = [0, 0];
  const sizes = columns.map(() => size);
  const text: string[][] = columns.map(() => []);
  const own = Math.max(0, (row.height ?? 0) - room.y * 2);
  // Trimmed text comes last, because it uses the height that others need.
  for (const short of [false, true])
    for (let i = 0; i < columns.length; i++) {
      const cell = cellOf(row, i);
      if (!cell.text) continue;
      const span = spans.at(at, i);
      if (span && (span.row !== at || span.column !== i)) continue;
      const look = lookAt(table, at, i);
      if (isShort(look.long) !== short) continue;
      const height = Math.max(own, tallest);
      const found = folded(table, cell.text, i, look, height, span);
      text[i] = found.lines;
      sizes[i] = found.size;
      largest = Math.max(largest, found.size);
      // One with several rows has their room too.
      if (!span || span.down < 2)
        tallest = Math.max(
          tallest,
          found.lines.length * found.size * lineHeight,
        );
    }
  // A separator without a title is only a band.
  const least = isTitle(table, at) && !tallest ? size * 0.7 : 0;
  const high = (tallest || size * lineHeight) + room.y * 2;
  const height = Math.max(row.height ?? 0, least || high);
  const laid = { key: name, text, sizes, height, largest };
  rows.set(row, laid);
  return laid;
}
const known = new WeakMap<Table, TableLayout>();
export function layoutOf(table: Table): TableLayout {
  let layout = known.get(table);
  if (layout) return layout;
  const { columns, size, font, bold, italic, side, density, long } = table;
  const widths = columns.map((x) => x.width);
  const looks = columns.map((x) =>
    [x.width, x.font, x.size, x.bold, x.italic, x.long].join(),
  );
  const key = [size, font, bold, italic, side, density, long, ...looks].join();
  const all = table.rows.map((row, i) => lay(table, row, i, key));
  const starts = (sizes: number[]) => {
    let at = 0;
    return [0, ...sizes.map((x) => (at += x))];
  };
  const heights = all.map((x) => x.height);
  const text = all.map((x) => x.text);
  for (const span of spansOf(table).list) {
    const { row, column, down } = span;
    if (down < 2) continue;
    const air = roomOf(table).y * 2;
    const last = row + down;
    const has = heights.slice(row, last).reduce((sum, x) => sum + x, 0);
    const look = lookAt(table, row, column);
    if (isShort(look.long)) {
      const { text: words } = cellOf(table.rows[row], column);
      if (!words) continue;
      // Other tables may use the same row, so its lines stay as they are.
      const { lines } = folded(table, words, column, look, has - air, span);
      text[row] = text[row].map((x, i) => (i === column ? lines : x));
    }
    const lines = text[row][column].length * all[row].sizes[column];
    const needed = lines * lineHeight + air;
    if (needed > has) heights[last - 1] += needed - has;
  }
  layout = {
    xs: starts(widths),
    ys: starts(heights),
    text,
    sizes: all.map((x) => x.sizes),
    largest: all.reduce((most, x) => Math.max(most, x.largest), 0),
  };
  known.set(table, layout);
  return layout;
}
/** Breaks all texts again, such as when their font has arrived. */
export function forgetTable(table: Table) {
  known.delete(table);
  for (const row of table.rows) rows.delete(row);
}
/** Gives a table the box that its rows and columns need. */
export function settled(table: Table): Table {
  const { xs, ys } = layoutOf(table);
  const [width, height] = [xs.at(-1)!, ys.at(-1)!];
  if (width === table.width && height === table.height) return table;
  const next = { ...table, width, height };
  known.set(next, layoutOf(table));
  return next;
}
/** Makes everything larger, also the letters. */
export function sized(table: Table, by: number): Table {
  const size = Math.min(400, Math.max(2, table.size * by));
  const real = size / table.size;
  const larger = (own: number) => Math.min(1000, Math.max(1, own * real));
  return settled({
    ...table,
    size,
    columns: table.columns.map((x) => ({
      ...x,
      width: x.width * real,
      ...(x.size && { size: larger(x.size) }),
    })),
    rows: table.rows.map((row) => {
      const own = row.cells.some((x) => typeof x !== "string" && x.size);
      if (!own && !row.height) return row;
      return {
        ...row,
        ...(row.height && { height: row.height * real }),
        cells: row.cells.map((x) =>
          typeof x !== "string" && x.size ? { ...x, size: larger(x.size) } : x,
        ),
      };
    }),
  });
}
/** The last start that is not after a place. */
export function indexAt(starts: number[], at: number) {
  let [low, high] = [0, starts.length - 2];
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle] <= at) low = middle;
    else high = middle - 1;
  }
  return low;
}
/** The box of some cells, from the corner of the table. */
export function boxOf({ xs, ys }: TableLayout, area: Area): Box {
  const { top, bottom, left, right } = area;
  const [x, y] = [xs[left], ys[top]];
  return { x, y, width: xs[right + 1] - x, height: ys[bottom + 1] - y };
}
/** How wide a column has to be, so that none of its lines breaks. */
export function fitting(table: Table, column: number) {
  const room = roomOf(table);
  let widest = 0;
  table.rows.forEach((row, i) => {
    // Merged ones have the room of several columns.
    const { left, right } = areaAt(table, i, column);
    if (left !== right) return;
    const cell = cellOf(row, column);
    if (!cell.text) return;
    const look = lookAt(table, i, column);
    const face = faceOfLook(look);
    for (const line of cell.text.split("\n"))
      widest = Math.max(widest, textWidth(line.trimEnd(), look.size, face));
  });
  const most = table.size * 40;
  return Math.ceil(
    Math.min(most, Math.max(table.size * 3, widest + room.x * 2 + 1)),
  );
}
