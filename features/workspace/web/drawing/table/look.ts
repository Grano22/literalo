import { cellOf, type TableData } from "../../../../../packages/shared/table";
import { mix, readable } from "../colors";
import type { Align, Face } from "../text";
import { lineHeight } from "../text";
import {
  faceOfCell,
  isFoot,
  isHead,
  roomOf,
  type Area,
  type Table,
  type TableLayout,
} from "./layout";

export const usualTint = "#087568";
export const tintOf = ({ tint = usualTint }: TableData) => tint;
export const bandOf = (table: TableData) =>
  table.band ?? mix(tintOf(table), 0.09);
export const edgeOf = (table: Table) => table.color ?? mix(tintOf(table), 0.32);
export const cornerOf = ({ round, size }: Table) => (round ? size * 0.6 : 0);
/**
 * Which body rows have the other color. Counting starts again after each
 * separator, so every part begins the same way.
 */
const counted = new WeakMap<
  TableData["rows"],
  { head?: true; all: boolean[] }
>();
function oddOf({ rows, head }: TableData) {
  const known = counted.get(rows);
  if (known && known.head === head) return known.all;
  let count = 0;
  const all = rows.map((row, i) => {
    if (row.section || (head && !i)) count = 0;
    else count++;
    return count % 2 === 1;
  });
  counted.set(rows, { head, all });
  return all;
}
/** What lies behind a cell. */
export function fillOf(table: Table, row: number, column: number): string {
  const line = table.rows[row];
  const own =
    (!line.section && cellOf(line, column).fill) ||
    line.fill ||
    (!line.section && !isHead(table, row) && table.columns[column].fill);
  if (own) return own;
  const tint = tintOf(table);
  const usual = table.fill ?? "#ffffff";
  if (isHead(table, row)) {
    const { headLook } = table;
    return headLook === "plain"
      ? usual
      : headLook === "light"
        ? mix(tint, 0.2)
        : tint;
  }
  if (line.section) return mix(tint, 0.26);
  if (isFoot(table, row)) return mix(tint, 0.16);
  if (table.side && !column) return mix(tint, 0.12);
  const { banded } = table;
  if (banded === "columns")
    return (column - (table.side ? 1 : 0)) % 2 ? usual : bandOf(table);
  if (banded && oddOf(table)[row] === (banded === "odd")) return bandOf(table);
  return usual;
}
export type Words = {
  text: string[];
  x: number;
  middle: number;
  align: Align;
  color: string;
  face: Face;
};
/** How and where the words of a cell are, from the corner of the table. */
export function wordsAt(
  table: Table,
  { xs, ys, text }: TableLayout,
  row: number,
  column: number,
): Words {
  const line = table.rows[row];
  const cell = cellOf(line, column);
  const room = roomOf(table);
  const left = xs[column] + room.x;
  const right = (line.section ? xs.at(-1)! : xs[column + 1]) - room.x;
  const align =
    cell.align ?? table.columns[column].align ?? table.align ?? "left";
  const x = { left, center: (left + right) / 2, right }[align];
  const lines = text[row][column] ?? [];
  const high = Math.max(1, lines.length) * table.size * lineHeight;
  const [top, bottom] = [ys[row], ys[row + 1]];
  const { vertical } = table;
  const middle =
    vertical === "top"
      ? top + room.y + high / 2
      : vertical === "bottom"
        ? bottom - room.y - high / 2
        : (top + bottom) / 2;
  const fill = fillOf(table, row, column);
  const plain = !isHead(table, row) || table.headLook === "plain";
  const color = cell.color ?? ((plain && table.letterColor) || readable(fill));
  return {
    text: lines,
    x,
    middle,
    align,
    color,
    face: faceOfCell(table, row, column, cell),
  };
}
export type Stroke = {
  from: [number, number];
  to: [number, number];
  width: number;
  color: string;
  /** Thin lines can be dashed, strong ones stay whole. */
  strong?: true;
};
/** All lines that touch some cells. Those along a row are drawn at once. */
export function strokesOf(
  table: Table,
  { xs, ys }: TableLayout,
  { top, bottom, left, right }: Area,
): Stroke[] {
  const { lines = "all", rows, columns } = table;
  const width = table.stroke ?? 1;
  const color = edgeOf(table);
  const strong = {
    width: Math.max(2.5, width * 2),
    color: tintOf(table),
    strong: true,
  } as const;
  const found: Stroke[] = [];
  const last = { row: rows.length - 1, column: columns.length - 1 };
  const [from, to] = [xs[left], xs[right + 1]];
  for (let row = top; row <= bottom; row++) {
    if (row === last.row) break;
    const y = ys[row + 1];
    // Under a plain header a strong line tells where the content begins.
    const under = isHead(table, row) && table.headLook === "plain";
    if (rows[row].rule || under)
      found.push({ from: [from, y], to: [to, y], ...strong });
    else if (lines === "all" || lines === "rows")
      found.push({ from: [from, y], to: [to, y], width, color });
  }
  for (let column = left; column <= right; column++) {
    if (column === last.column) break;
    const { rule } = columns[column];
    if (!rule && lines !== "all" && lines !== "columns") continue;
    const x = xs[column + 1];
    // Titles go across the table, so the line stops there.
    let start = top;
    // On a header with the same color it would not be seen.
    if (rule && !top && isHead(table, 0) && !table.headLook) {
      found.push({ ...strong, from: [x, 0], to: [x, ys[1]], color });
      start = 1;
    }
    for (let row = start; row <= bottom + 1; row++) {
      if (row <= bottom && !rows[row].section) continue;
      if (row > start)
        found.push({
          from: [x, ys[start]],
          to: [x, ys[row]],
          ...(rule ? strong : { width, color }),
        });
      start = row + 1;
    }
  }
  return found;
}
export const outlined = ({ lines = "all" }: TableData) =>
  lines === "all" || lines === "outside";
