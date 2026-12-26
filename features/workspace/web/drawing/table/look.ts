import {
  areaAt,
  cellOf,
  spansOf,
  type TableData,
} from "../../../../../packages/shared/table";
import { mix, readable } from "../colors";
import type { Align, Drawn } from "../text";
import { lineHeight } from "../text";
import {
  faceOfLook,
  lookAt,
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
    if (row.sub || (head && !i)) count = 0;
    else count++;
    return count % 2 === 1;
  });
  counted.set(rows, { head, all });
  return all;
}
/** What lies behind a cell. */
export function fillOf(table: Table, y: number, x: number): string {
  const { top: row, left: column } = areaAt(table, y, x);
  const line = table.rows[row];
  const own =
    cellOf(line, column).fill ||
    line.fill ||
    (!line.sub && !isHead(table, row) && table.columns[column].fill);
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
  if (line.sub) return mix(tint, 0.26);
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
  size: number;
  face: Drawn;
};
/** How and where the words of a cell are, from the corner of the table. */
export function wordsAt(
  table: Table,
  { xs, ys, text, sizes }: TableLayout,
  row: number,
  column: number,
): Words {
  const look = lookAt(table, row, column);
  const size = sizes[row][column];
  const room = roomOf(table);
  const left = xs[column] + room.x;
  const area = areaAt(table, row, column);
  const right = xs[area.right + 1] - room.x;
  const { align, vertical } = look;
  const x = { left, center: (left + right) / 2, right }[align];
  const lines = text[row][column] ?? [];
  const high = Math.max(1, lines.length) * size * lineHeight;
  const [top, bottom] = [ys[row], ys[area.bottom + 1]];
  const middle =
    vertical === "top"
      ? top + room.y + high / 2
      : vertical === "bottom"
        ? bottom - room.y - high / 2
        : (top + bottom) / 2;
  const fill = fillOf(table, row, column);
  const plain = !isHead(table, row) || table.headLook === "plain";
  const color = look.color ?? ((plain && table.letterColor) || readable(fill));
  return {
    text: lines,
    x,
    middle,
    align,
    color,
    size,
    face: {
      ...faceOfLook(look),
      ...(look.underline && { underline: true }),
      ...(look.strike && { strike: true }),
    },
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
  const spans = spansOf(table);
  /** Where lines are drawn: not through merged cells. */
  const parts = (from: number, to: number, joined: (i: number) => boolean) => {
    if (!spans.list.length) return [[from, to]];
    const all: number[][] = [];
    for (let i = from; i <= to; i++)
      if (joined(i)) continue;
      else if (all.at(-1)?.[1] === i - 1) all.at(-1)![1] = i;
      else all.push([i, i]);
    return all;
  };
  const same = (row: number, column: number, y: number, x: number) => {
    const span = spans.at(row, column);
    return !!span && span === spans.at(y, x);
  };
  for (let row = top; row <= bottom; row++) {
    if (row === last.row) break;
    const y = ys[row + 1];
    // Under a plain header a strong line tells where the content begins.
    const under = isHead(table, row) && table.headLook === "plain";
    const thick = rows[row].rule || under;
    if (!thick && lines !== "all" && lines !== "rows") continue;
    const joined = (x: number) => same(row, x, row + 1, x);
    for (const [from, to] of parts(left, right, joined))
      found.push({
        from: [xs[from], y],
        to: [xs[to + 1], y],
        ...(thick ? strong : { width, color }),
      });
  }
  for (let column = left; column <= right; column++) {
    if (column === last.column) break;
    const { rule } = columns[column];
    if (!rule && lines !== "all" && lines !== "columns") continue;
    const x = xs[column + 1];
    const joined = (y: number) => same(y, column, y, column + 1);
    for (const [from, to] of parts(top, bottom, joined)) {
      const line = (from: number, to: number, look: object) =>
        found.push({
          from: [x, ys[from]],
          to: [x, ys[to]],
          ...{ width, color },
          ...look,
        });
      // On a header with the same color it would not be seen.
      const dark = rule && !from && isHead(table, 0) && !table.headLook;
      if (dark) line(0, 1, { width: strong.width, strong: true });
      const start = dark ? 1 : from;
      if (to >= start) line(start, to + 1, rule ? strong : {});
    }
  }
  return found;
}
export const outlined = ({ lines = "all" }: TableData) =>
  lines === "all" || lines === "outside";
