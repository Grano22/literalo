import {
  areaAt,
  bodyOf,
  cellOf,
  mostColumns,
  mostLetters,
  mostRows,
  spansOf,
  standsAlone,
  isCovered,
  type Area,
  type Span,
  type Cell,
  type Column,
  type Row,
  type StyledCell,
  type TableData,
} from "../../../../../packages/shared/table";
import { only } from "../cards";

// Every function gives a new table and leaves the old one as it was.

/** Cells without a look are kept as text only, so files stay small. */
export function asCell(cell: StyledCell): Cell {
  const { text, ...look } = cell;
  const rest = only(look);
  return Object.keys(rest).length ? { text, ...rest } : text;
}
const filled = ({ cells }: Row, columns: number): Cell[] =>
  Array.from({ length: columns }, (_, i) => cells[i] ?? "");
/** Takes some of a list to another place, counted before they are taken. */
export function carried<T>(list: T[], from: number, to: number, at: number) {
  if (at >= from && at <= to + 1) return list;
  const taken = list.slice(from, to + 1);
  const rest = [...list.slice(0, from), ...list.slice(to + 1)];
  rest.splice(at > to ? at - taken.length : at, 0, ...taken);
  return rest;
}
/** Puts merged cells on other places or gives them another size. */
function respan<T extends TableData>(
  table: T,
  changes: { from: Span; to: Span }[],
): T {
  if (!changes.length) return table;
  const rows = [...table.rows];
  const write = (row: number, column: number, cell: Cell) => {
    const cells = filled(rows[row], table.columns.length);
    cells[column] = cell;
    rows[row] = { ...rows[row], cells };
  };
  const all = changes.map(({ from, to }) => {
    const {
      across: _,
      down: __,
      ...cell
    } = cellOf(rows[from.row], from.column);
    return { from, to, cell };
  });
  for (const { from } of all) write(from.row, from.column, "");
  for (const { to, cell } of all) {
    const { across, down } = to;
    const size = {
      ...(across > 1 && { across }),
      ...(down > 1 && { down }),
    };
    write(to.row, to.column, asCell({ ...cell, ...size }));
  }
  return { ...table, rows };
}
/** Leaves nothing under merged cells, and no size that is not possible. */
export function tidy<T extends TableData>(table: T): T {
  const spans = spansOf(table);
  const sized = ({ cells }: Row) =>
    cells.some((x) => typeof x !== "string" && (x.across || x.down));
  let changed = false;
  const rows = table.rows.map((row, i) => {
    if (!spans.key(i) && !sized(row)) return row;
    const cells = row.cells.map((cell, column) => {
      if (isCovered(table, i, column)) return "";
      if (typeof cell === "string") return cell;
      const { across, down, ...rest } = cell;
      const span = spans.at(i, column);
      return asCell({
        ...rest,
        ...(span && span.across > 1 && { across: span.across }),
        ...(span && span.down > 1 && { down: span.down }),
      });
    });
    if (JSON.stringify(cells) === JSON.stringify(row.cells)) return row;
    changed = true;
    return { ...row, cells };
  });
  return changed ? { ...table, rows } : table;
}
type Kind = "rows" | "columns";
const linesOf = (span: Span, kind: Kind) =>
  kind === "rows" ? [span.row, span.down] : [span.column, span.across];
const withLines = (span: Span, kind: Kind, start: number, size: number) =>
  kind === "rows"
    ? { ...span, row: start, down: size }
    : { ...span, column: start, across: size };
/** Merged cells grow when something is put inside of them. */
function stretched<T extends TableData>(
  table: T,
  kind: Kind,
  at: number,
  count: number,
) {
  return respan(
    table,
    spansOf(table).list.flatMap((from) => {
      const [start, size] = linesOf(from, kind);
      if (at <= start || at >= start + size) return [];
      return { from, to: withLines(from, kind, start, size + count) };
    }),
  );
}
/** Merged cells lose the lines that are taken away, but not their words. */
function shrunk<T extends TableData>(
  table: T,
  kind: Kind,
  gone: (line: number) => boolean,
) {
  return respan(
    table,
    spansOf(table).list.flatMap((from) => {
      const [start, size] = linesOf(from, kind);
      const lines = Array.from({ length: size }, (_, i) => start + i);
      const kept = lines.filter((x) => !gone(x));
      if (!kept.length || kept.length === size) return [];
      return { from, to: withLines(from, kind, kept[0], kept.length) };
    }),
  );
}
type Ruled = { rule?: true };
const ruled = <T extends Ruled>(item: T, rule = true) => {
  if (!!item.rule === rule) return item;
  const { rule: _, ...rest } = item;
  return (rule ? { ...rest, rule } : rest) as T;
};
/**
 * A strong line separates groups, so it does not go along with what stands
 * before it. Only the first of all takes it, or it would be lost.
 */
function carriedRuled<T extends Ruled>(
  list: T[],
  from: number,
  to: number,
  at: number,
  first: number,
) {
  if (at >= from && at <= to + 1) return list;
  const next = [...list];
  if (next[to].rule && from > first) {
    next[to] = ruled(next[to], false);
    next[from - 1] = ruled(next[from - 1]);
  }
  // From above it becomes the last of the group, and from below the first.
  if (at > to + 1 && next[at - 1].rule) {
    next[at - 1] = ruled(next[at - 1], false);
    next[to] = ruled(next[to]);
  }
  return carried(next, from, to, at);
}
/** Takes some of a list away, and leaves the line that was between groups. */
function dropped<T extends Ruled>(
  list: T[],
  from: number,
  to: number,
  first: number,
) {
  const next = [...list];
  if (from > first && list.slice(from, to + 1).some((x) => x.rule))
    next[from - 1] = ruled(next[from - 1]);
  next.splice(from, to - from + 1);
  return next;
}
const put = <T>(list: T[], at: number, more: T[]) => [
  ...list.slice(0, at),
  ...more,
  ...list.slice(at),
];
/** Where rows may go: not before the header and not after the total. */
export const between = (
  at: number,
  { from, to }: { from: number; to: number },
) => Math.max(from, Math.min(to, at));

export function addRows<T extends TableData>(
  table: T,
  at: number,
  rows: Row[],
): T {
  const { from, to } = bodyOf(table);
  // Each row is an object of its own, so it can be found after a move.
  const more = rows
    .slice(0, mostRows - table.rows.length)
    .map((row) => ({ ...row }));
  if (!more.length) return table;
  const place = between(at, { from, to });
  const next = stretched(table, "rows", place, more.length);
  return { ...next, rows: put(next.rows, place, more) };
}
export const emptyRow = (): Row => ({ cells: [] });
/** New columns are as wide as the one beside them. */
export function addColumns<T extends TableData>(
  table: T,
  at: number,
  count = 1,
): T {
  const more = Math.min(count, mostColumns - table.columns.length);
  if (more < 1) return table;
  const { width } = table.columns[Math.max(0, at - 1)];
  const columns: Column[] = Array.from({ length: more }, () => ({ width }));
  const { length } = table.columns;
  const next = stretched(table, "columns", at, more);
  const { list } = spansOf(table);
  // A cell across the whole table stays that way, also at its ends.
  const whole = new Set(
    list.flatMap((x) => (x.across === length ? x.row : [])),
  );
  return {
    ...next,
    columns: put(table.columns, at, columns),
    rows: next.rows.map((row, i) => {
      const cells = filled(row, length);
      if (!whole.has(i))
        return { ...row, cells: put(cells, at, Array<Cell>(more).fill("")) };
      const across = length + more;
      return { ...row, cells: [asCell({ ...cellOf(row, 0), across })] };
    }),
  };
}
/** Nothing changes when nothing would be left. */
export function dropRows<T extends TableData>(
  table: T,
  from: number,
  to: number,
): T {
  const { rows: left } = shrunk(table, "rows", (x) => x >= from && x <= to);
  const rows = dropped(left, from, to, bodyOf(table).from);
  return rows.length ? { ...table, rows } : table;
}
export function dropColumns<T extends TableData>(
  table: T,
  from: number,
  to: number,
): T {
  const kept = <C>(list: C[]) => list.filter((_, i) => i < from || i > to);
  const columns = dropped(table.columns, from, to, 0);
  if (!columns.length) return table;
  const left = shrunk(table, "columns", (x) => x >= from && x <= to);
  const rows = left.rows.map((row) => ({
    ...row,
    cells: kept(filled(row, table.columns.length)),
  }));
  return { ...table, columns, rows };
}
/** Where moved lines really go: never into the middle of a merged cell. */
export function placeFor(
  table: TableData,
  kind: Kind,
  from: number,
  to: number,
  at: number,
  /** Where to leave a merged cell, or to its closer end. */
  toward = 0,
) {
  const { length } = table.columns;
  const first = kind === "columns" && table.side && length > 1 ? 1 : 0;
  let place =
    kind === "rows" ? between(at, bodyOf(table)) : Math.max(first, at);
  const { list } = spansOf(table);
  for (let moved = true; moved;) {
    moved = false;
    for (const span of list) {
      const [start, size] = linesOf(span, kind);
      const end = start + size;
      // What is moved within one cell stays a part of it.
      if (place <= start || place >= end || (from >= start && to < end))
        continue;
      if (kind === "columns" && size === length) continue;
      const near = place - start < end - place ? -1 : 1;
      toward ||= near;
      // Nothing goes before the first column when it is a header.
      if (start < first) toward = 1;
      place = toward < 0 ? start : end;
      moved = true;
    }
  }
  return place;
}
/** Merged cells keep together what stays side by side. */
function followed<T extends TableData>(
  table: T,
  kind: Kind,
  from: number,
  to: number,
  at: number,
) {
  const inside = (x: number) => x >= from && x <= to;
  const count = to - from + 1;
  const lands = (x: number) =>
    inside(x)
      ? x - from + (at > to ? at - count : at)
      : x > to && x < at
        ? x - count
        : x < from && x >= at
          ? x + count
          : x;
  return respan(
    table,
    spansOf(table).list.flatMap((span) => {
      const [start, size] = linesOf(span, kind);
      const lines = Array.from({ length: size }, (_, i) => start + i);
      const joined = (list: number[]) => {
        const places = list.map(lands).sort((a, b) => a - b);
        return places.at(-1)! - places[0] === places.length - 1;
      };
      const rest = lines.filter((x) => !inside(x));
      const kept = joined(lines)
        ? lines
        : rest.length && joined(rest)
          ? rest
          : [start];
      // The words go to the line that will be the first.
      const first = kept.reduce((a, b) => (lands(a) < lands(b) ? a : b));
      if (first === start && kept.length === size) return [];
      return { from: span, to: withLines(span, kind, first, kept.length) };
    }),
  );
}
export function moveRows<T extends TableData>(
  table: T,
  from: number,
  to: number,
  at: number,
): T {
  const body = bodyOf(table);
  // The header and the total stay where they are.
  if (from < body.from || to >= body.to) return table;
  const place = placeFor(table, "rows", from, to, at);
  if (place >= from && place <= to + 1) return table;
  const next = followed(table, "rows", from, to, place);
  const rows = carriedRuled(next.rows, from, to, place, body.from);
  return { ...table, rows };
}
export function moveColumns<T extends TableData>(
  table: T,
  from: number,
  to: number,
  at: number,
): T {
  const first = table.side && table.columns.length > 1 ? 1 : 0;
  if (from < first) return table;
  const place = placeFor(table, "columns", from, to, at);
  const columns = carriedRuled(table.columns, from, to, place, first);
  if (columns === table.columns) return table;
  const next = followed(table, "columns", from, to, place);
  const rows = next.rows.map((row) => ({
    ...row,
    cells: carried(filled(row, columns.length), from, to, place),
  }));
  return { ...table, columns, rows };
}
/** Changes some cells. Rows without a difference stay the same. */
export function setCells<T extends TableData>(
  table: T,
  { top, bottom, left, right }: Area,
  run: (cell: StyledCell, row: number, column: number) => StyledCell,
): T {
  const rows = table.rows.map((row, i) => {
    if (i < top || i > bottom) return row;
    const cells = filled(row, table.columns.length);
    let same = true;
    for (let column = left; column <= right; column++) {
      if (isCovered(table, i, column)) continue;
      const before = cellOf(row, column);
      const { text, ...look } = run(before, i, column);
      const next = asCell({ ...look, text: text.slice(0, mostLetters) });
      if (JSON.stringify(next) === JSON.stringify(asCell(before))) continue;
      cells[column] = next;
      same = false;
    }
    return same ? row : { ...row, cells };
  });
  return rows.every((row, i) => row === table.rows[i])
    ? table
    : { ...table, rows };
}
export const setRows = <T extends TableData>(
  table: T,
  from: number,
  to: number,
  look: Partial<Row>,
): T => ({
  ...table,
  rows: table.rows.map((row, i) =>
    i < from || i > to
      ? row
      : { ...(only({ ...row, ...look }) as Row), cells: row.cells },
  ),
});
export const setColumns = <T extends TableData>(
  table: T,
  from: number,
  to: number,
  look: Partial<Column>,
): T => ({
  ...table,
  columns: table.columns.map((column, i) =>
    i < from || i > to ? column : (only({ ...column, ...look }) as Column),
  ),
});
/** Where something is after it was taken to another place. */
export function landed(
  table: TableData,
  kind: Kind,
  from: number,
  to: number,
  at: number,
) {
  const place = placeFor(table, kind, from, to, at);
  return place > to ? place - (to - from + 1) : place;
}
/** Sorts rows by a column. Those between two separators stay there. */
export function sortRows<T extends TableData>(
  table: T,
  column: number,
  down: boolean,
  locale?: string,
): T {
  const { from, to } = bodyOf(table);
  const { compare } = new Intl.Collator(locale, { numeric: true });
  const text = (row: number) => {
    const { top, left } = areaAt(table, row, column);
    return cellOf(table.rows[top], left).text.trim();
  };
  // Rows with a merged cell are one block, and it goes with its first row.
  const joined = new Set(
    spansOf(table).list.flatMap(({ row, down }) =>
      Array.from({ length: down - 1 }, (_, i) => row + i),
    ),
  );
  type Block = { text: string; rows: Row[] };
  const order = ({ text: one }: Block, { text: other }: Block) => {
    // Empty ones are last, whatever the direction is.
    if (!one || !other) return one ? -1 : other ? 1 : 0;
    return compare(one, other) * (down ? -1 : 1);
  };
  const rows = [...table.rows];
  let start = from;
  for (let i = from; i <= to; i++) {
    const { sub, rule } = i < to ? rows[i] : { sub: true };
    if (!sub && (!rule || joined.has(i))) continue;
    // A strong line is after the last row of its group, whichever that is.
    const end = sub ? i : i + 1;
    const line = rule && !sub;
    if (line) rows[i] = ruled(rows[i], false);
    const blocks: Block[] = [];
    for (let j = start; j < end; j++)
      if (j > start && joined.has(j - 1)) blocks.at(-1)!.rows.push(rows[j]);
      else blocks.push({ text: text(j), rows: [rows[j]] });
    const group = blocks.sort(order).flatMap((x) => x.rows);
    if (line) group.push(ruled(group.pop()!));
    rows.splice(start, end - start, ...group);
    start = i + 1;
  }
  const same = (row: Row, i: number) =>
    row.cells === table.rows[i].cells && row.rule === table.rows[i].rule;
  return rows.every(same) ? table : { ...table, rows };
}
/** Makes an area larger until no merged cell is cut by it. */
export function wholeArea(table: TableData, area: Area): Area {
  const { list } = spansOf(table);
  let { top, bottom, left, right } = area;
  for (let grown = true; grown;) {
    grown = false;
    for (const { row, column, down, across } of list) {
      const [low, end] = [row + down - 1, column + across - 1];
      if (row > bottom || low < top || column > right || end < left) continue;
      if (row >= top && low <= bottom && column >= left && end <= right)
        continue;
      [top, bottom] = [Math.min(top, row), Math.max(bottom, low)];
      [left, right] = [Math.min(left, column), Math.max(right, end)];
      grown = true;
    }
  }
  return { top, bottom, left, right };
}
export type MergeProblem =
  { type: "rows" } | { type: "groups"; sizes: number[] };
/** Why an area cannot become one cell, and which sizes a subheader allows. */
export function mergeProblem(
  table: TableData,
  { top, bottom, left, right }: Area,
): MergeProblem | undefined {
  if (bottom > top)
    for (let row = top; row <= bottom; row++)
      if (standsAlone(table, row)) return { type: "rows" };
  const { length } = table.columns;
  const across = right - left + 1;
  if (!table.rows[top].sub || across === length) return;
  // Even groups fill the row. A header at the side is not one of them.
  const side = table.side && length > 1 ? 1 : 0;
  const wide = length - side;
  if (left >= side && !(wide % across) && !((left - side) % across)) return;
  const sizes = Array.from({ length: wide }, (_, i) => i + 1);
  return {
    type: "groups",
    sizes: sizes.filter((x) => x > 1 && x < length && !(wide % x)),
  };
}
/** Makes one cell of several, with the words of all. */
export function merge<T extends TableData>(table: T, area: Area): T {
  const { top, bottom, left, right } = area;
  const words = table.rows
    .slice(top, bottom + 1)
    .map(({ cells }) =>
      cells
        .slice(left, right + 1)
        .map((x) => (typeof x === "string" ? x : x.text).trim())
        .filter(Boolean)
        .join(" "),
    )
    .filter(Boolean)
    .join("\n")
    .slice(0, mostLetters);
  const [down, across] = [bottom - top + 1, right - left + 1];
  const plain = split(table, area);
  const rows = plain.rows.map((row, i) => {
    if (i < top || i > bottom) return row;
    const cells = filled(row, table.columns.length);
    const first = cellOf(row, left);
    cells.fill("", left, right + 1);
    if (i === top)
      cells[left] = asCell({
        ...first,
        text: words,
        ...(across > 1 && { across }),
        ...(down > 1 && { down }),
      });
    return { ...row, cells };
  });
  return { ...table, rows };
}
/** Makes several cells of the merged ones again. The first keeps the words. */
export function split<T extends TableData>(
  table: T,
  { top, bottom, left, right }: Area,
): T {
  const inside = spansOf(table).list.filter(
    ({ row, column, down, across }) =>
      row <= bottom &&
      row + down > top &&
      column <= right &&
      column + across > left,
  );
  return respan(
    table,
    inside.map((from) => ({ from, to: { ...from, down: 1, across: 1 } })),
  );
}
/** Writes texts from a cell on. The table grows when they need more room. */
export function fillIn<T extends TableData>(
  table: T,
  row: number,
  column: number,
  texts: string[][],
): T {
  const wide = Math.max(...texts.map((x) => x.length));
  const missing = {
    columns: column + wide - table.columns.length,
    rows: row + texts.length - table.rows.length,
  };
  let next = table;
  if (missing.columns > 0)
    next = addColumns(next, next.columns.length, missing.columns);
  if (missing.rows > 0)
    next = addRows(
      next,
      next.rows.length,
      Array.from({ length: missing.rows }, emptyRow),
    );
  const area = {
    ...{ top: row, bottom: row + texts.length - 1 },
    ...{
      left: column,
      right: Math.min(next.columns.length, column + wide) - 1,
    },
  };
  // Copied cells need a place of their own.
  if (texts.length > 1 || wide > 1) next = split(next, area);
  return setCells(next, area, (cell, i, j) => ({
    ...cell,
    text: texts[i - row][j - column] ?? "",
  }));
}
