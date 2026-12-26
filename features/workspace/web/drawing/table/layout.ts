import {
  areaAt,
  cellOf,
  isTitle,
  spansOf,
  type Area,
  type Row,
  type StyledCell,
  type TableData,
} from "../../../../../packages/shared/table";
import type { Box } from "../path";
import type { Of } from "../pieces";
import { lineHeight, textWidth, wrap, type Face } from "../text";

export type Table = Of<"table">;
export type Place = { row: number; column: number };
export type TableLayout = {
  /** Where columns and rows start, and at last where the table ends. */
  xs: number[];
  ys: number[];
  /** The lines of each cell. */
  text: string[][][];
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
/** How the letters of a cell are set. */
export function faceOfCell(
  table: Table,
  row: number,
  column: number,
  cell: StyledCell,
): Face {
  const strong =
    isHead(table, row) ||
    isFoot(table, row) ||
    (table.side && !column) ||
    table.rows[row].sub;
  const { font } = table;
  const bold = cell.bold || table.bold || strong;
  const italic = cell.italic || table.italic;
  return {
    ...(font && { font }),
    ...(bold && { bold }),
    ...(italic && { italic }),
  };
}

export type { Area };
type Laid = { key: string; text: string[][]; height: number };
/** Rows never change, so a letter in one row does not break the others again. */
const rows = new WeakMap<Row, Laid>();
function lay(table: Table, row: Row, at: number, key: string): Laid {
  const strong = isHead(table, at) || isFoot(table, at) ? "strong" : "";
  const spans = spansOf(table);
  const own = strong + spans.key(at) + key;
  const known = rows.get(row);
  if (known?.key === own) return known;
  const { size, columns } = table;
  const room = roomOf(table);
  let lines = 0;
  const text = columns.map(({ width }, i) => {
    const cell = cellOf(row, i);
    const span = spans.at(at, i);
    if (!cell.text || (span && (span.row !== at || span.column !== i)))
      return [];
    let space = width - room.x * 2;
    for (let j = 1; j < (span?.across ?? 1); j++) space += columns[i + j].width;
    const face = faceOfCell(table, at, i, cell);
    const found = wrap(cell.text, Math.max(size / 2, space), size, face);
    // One with several rows has their room too.
    if (!span || span.down < 2) lines = Math.max(lines, found.length);
    return found;
  });
  // A separator without a title is only a band.
  const least = isTitle(table, at) && !lines ? size * 0.7 : 0;
  const high = Math.max(1, lines) * size * lineHeight + room.y * 2;
  const height = Math.max(row.height ?? 0, least || high);
  const laid = { key: own, text, height };
  rows.set(row, laid);
  return laid;
}
const known = new WeakMap<Table, TableLayout>();
export function layoutOf(table: Table): TableLayout {
  let layout = known.get(table);
  if (layout) return layout;
  const { columns, size, font, bold, italic, side, density } = table;
  const widths = columns.map((x) => x.width);
  const key = [size, font, bold, italic, side, density, ...widths].join();
  const all = table.rows.map((row, i) => lay(table, row, i, key));
  const starts = (sizes: number[]) => {
    let at = 0;
    return [0, ...sizes.map((x) => (at += x))];
  };
  const heights = all.map((x) => x.height);
  for (const { row, column, down } of spansOf(table).list) {
    if (down < 2) continue;
    const lines = all[row].text[column].length;
    const needed = lines * size * lineHeight + roomOf(table).y * 2;
    const last = row + down;
    const has = heights.slice(row, last).reduce((sum, x) => sum + x, 0);
    if (needed > has) heights[last - 1] += needed - has;
  }
  layout = {
    xs: starts(widths),
    ys: starts(heights),
    text: all.map((x) => x.text),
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
  return settled({
    ...table,
    size,
    columns: table.columns.map((x) => ({ ...x, width: x.width * real })),
    rows: table.rows.map((x) =>
      x.height ? { ...x, height: x.height * real } : x,
    ),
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
    const face = faceOfCell(table, i, column, cell);
    for (const line of cell.text.split("\n"))
      widest = Math.max(widest, textWidth(line.trimEnd(), table.size, face));
  });
  const most = table.size * 40;
  return Math.ceil(
    Math.min(most, Math.max(table.size * 3, widest + room.x * 2 + 1)),
  );
}
