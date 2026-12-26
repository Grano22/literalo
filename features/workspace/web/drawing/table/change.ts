import {
  bodyOf,
  cellOf,
  mostColumns,
  mostLetters,
  mostRows,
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
  return { ...table, rows: put(table.rows, between(at, { from, to }), more) };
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
  return {
    ...table,
    columns: put(table.columns, at, columns),
    rows: table.rows.map((row) => ({
      ...row,
      // Titles are in the first cell, whatever is put before it.
      cells: row.section
        ? row.cells
        : put(filled(row, length), at, Array<Cell>(more).fill("")),
    })),
  };
}
/** Nothing changes when nothing would be left. */
export function dropRows<T extends TableData>(
  table: T,
  from: number,
  to: number,
): T {
  const rows = dropped(table.rows, from, to, bodyOf(table).from);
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
  const rows = table.rows.map((row) =>
    row.section
      ? row
      : { ...row, cells: kept(filled(row, table.columns.length)) },
  );
  return { ...table, columns, rows };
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
  const place = between(at, body);
  const rows = carriedRuled(table.rows, from, to, place, body.from);
  return rows === table.rows ? table : { ...table, rows };
}
export function moveColumns<T extends TableData>(
  table: T,
  from: number,
  to: number,
  at: number,
): T {
  const first = table.side && table.columns.length > 1 ? 1 : 0;
  if (from < first) return table;
  const place = Math.max(first, at);
  const columns = carriedRuled(table.columns, from, to, place, first);
  if (columns === table.columns) return table;
  const rows = table.rows.map((row) =>
    row.section
      ? row
      : {
          ...row,
          cells: carried(filled(row, columns.length), from, to, place),
        },
  );
  return { ...table, columns, rows };
}
type Area = { top: number; bottom: number; left: number; right: number };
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
    const last = row.section ? 0 : right;
    for (let column = row.section ? 0 : left; column <= last; column++) {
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
  kind: "rows" | "columns",
  from: number,
  to: number,
  at: number,
) {
  const place =
    kind === "rows"
      ? between(at, bodyOf(table))
      : Math.max(table.side ? 1 : 0, at);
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
  const text = (row: Row) => cellOf(row, column).text.trim();
  const order = (a: Row, b: Row) => {
    const [one, other] = [text(a), text(b)];
    // Empty ones are last, whatever the direction is.
    if (!one || !other) return one ? -1 : other ? 1 : 0;
    return compare(one, other) * (down ? -1 : 1);
  };
  const rows = [...table.rows];
  let start = from;
  for (let i = from; i <= to; i++) {
    const { section, rule } = i < to ? rows[i] : { section: true };
    if (!section && !rule) continue;
    // A strong line is after the last row of its group, whichever that is.
    const end = section ? i : i + 1;
    const group = rows.slice(start, end).sort(order);
    if (rule && !section) {
      const last = group.length - 1;
      group.forEach((row, j) => (group[j] = ruled(row, j === last)));
    }
    rows.splice(start, end - start, ...group);
    start = i + 1;
  }
  return rows.every((row, i) => row === table.rows[i])
    ? table
    : { ...table, rows };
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
  return setCells(next, area, (cell, i, j) => ({
    ...cell,
    text: texts[i - row][j - column] ?? "",
  }));
}
