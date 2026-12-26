import { z } from "zod";

// Tables on a board, for the page that draws them and for agents that read them.

export const mostRows = 1000;
export const mostColumns = 50;
export const mostLetters = 2000;
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const on = z.literal(true).optional();
const align = z.enum(["left", "center", "right"]).optional();
const words = z.string().max(mostLetters);
/** What happens to text that is wider than its cell. */
export const longTexts = ["wrap", "break", "trim", "cut", "shrink"] as const;
const long = z.enum(longTexts).optional();
/** Text that differs from the rest of the table. False switches off. */
const textLook = {
  font: z.string().max(40).optional(),
  size: z.number().min(1).max(1000).optional(),
  color: color.optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  strike: z.boolean().optional(),
  align,
  vertical: z.enum(["top", "middle", "bottom"]).optional(),
  long,
};
/** Cells without a look of their own are only text, because most are. */
const cell = z.union([
  words,
  z.strictObject({
    text: words,
    fill: color.optional(),
    ...textLook,
    /** How many columns and rows a merged cell covers. */
    across: z.number().int().min(2).max(mostColumns).optional(),
    down: z.number().int().min(2).max(mostRows).optional(),
  }),
]);
export const bandings = ["odd", "even", "columns"] as const;
export const lineKinds = ["all", "rows", "columns", "outside", "none"] as const;
export const headLooks = ["solid", "light", "plain"] as const;
export const densities = ["compact", "airy"] as const;
export const tableFields = {
  columns: z
    .array(
      z.strictObject({
        width: z.number().min(1).max(1e5),
        ...textLook,
        fill: color.optional(),
        /** A strong line after it. */
        rule: on,
      }),
    )
    .min(1)
    .max(mostColumns),
  rows: z
    .array(
      z
        .strictObject({
          cells: z.array(cell).max(mostColumns),
          /** Rows are never lower than their text. */
          height: z.number().min(1).max(1e5).optional(),
          fill: color.optional(),
          rule: on,
          /** A subheader, which begins a part of the table. */
          sub: on,
          /** How the first tables called a subheader with one merged cell. */
          section: on,
        })
        .transform(({ section, ...row }) => {
          if (!section) return row;
          const [first = ""] = row.cells;
          const own = typeof first === "string" ? { text: first } : first;
          return {
            ...row,
            sub: true as const,
            cells: [{ ...own, across: mostColumns }],
          };
        }),
    )
    .min(1)
    .max(mostRows),
  /** Whether the first row, the first column and the last row stand out. */
  head: on,
  side: on,
  foot: on,
  headLook: z.enum(headLooks).optional(),
  /** The color that headers, bands and strong lines are made of. */
  tint: color.optional(),
  /** Which rows or columns have another color, and which one. */
  banded: z.enum(bandings).optional(),
  band: color.optional(),
  fill: color.optional(),
  lines: z.enum(lineKinds).optional(),
  density: z.enum(densities).optional(),
  round: on,
  underline: on,
  strike: on,
  long,
};
const data = z.object(tableFields);
export type TableData = z.infer<typeof data>;
export type Row = TableData["rows"][number];
export type Column = TableData["columns"][number];
export type Cell = Row["cells"][number];
export type StyledCell = Exclude<Cell, string>;
/** Rows may be shorter than the table, so cells can be missing. */
export const cellOf = (row: Row, column: number): StyledCell => {
  const cell = row.cells[column] ?? "";
  return typeof cell === "string" ? { text: cell } : cell;
};
export const textsOf = (row: Row, columns: number) =>
  Array.from({ length: columns }, (_, i) => cellOf(row, i).text);
/** Everything that is written in a table. */
export const wordsOfTable = ({ rows, columns }: TableData) =>
  rows.flatMap((row) => textsOf(row, columns.length)).filter(Boolean);
/** The rows that can be moved and sorted: from the first to before the last. */
export const bodyOf = ({ head, foot, rows }: TableData) => {
  const from = head && rows.length > 1 ? 1 : 0;
  const to = foot && rows.length - from > 1 ? rows.length - 1 : rows.length;
  return { from, to };
};
/** A merged cell: where it begins and how many rows and columns it has. */
export type Span = {
  row: number;
  column: number;
  down: number;
  across: number;
};
/** Rows and columns from the first to the last, both included. */
export type Area = { top: number; bottom: number; left: number; right: number };
export type Spans = {
  list: Span[];
  at(row: number, column: number): Span | undefined;
  /** Tells apart how the cells of a row are merged. */
  key(row: number): string;
};
/** The header, subheaders and the total are never merged with other rows. */
export function standsAlone(table: TableData, row: number) {
  const { from, to } = bodyOf(table);
  return row < from || row >= to || !!table.rows[row].sub;
}
const own = new WeakMap<Row, number[]>();
/** The columns where a merged cell begins. Rows never change. */
function mergedIn(row: Row) {
  let found = own.get(row);
  if (!found) {
    found = row.cells.flatMap((x, i) =>
      typeof x !== "string" && (x.across || x.down) ? i : [],
    );
    own.set(row, found);
  }
  return found;
}
const none: Spans = { list: [], at: () => undefined, key: () => "" };
const known = new WeakMap<Row[], { key: string; spans: Spans }>();
/**
 * All merged cells. What a file says is cut to what is possible, so nothing
 * lies over something else or beyond the table.
 */
export function spansOf(table: TableData): Spans {
  const { rows, columns } = table;
  const key = [columns.length, table.head, table.foot].join();
  const last = known.get(rows);
  if (last?.key === key) return last.spans;
  const list: Span[] = [];
  const cells = new Map<number, Span>();
  const place = (row: number, column: number) => row * mostColumns + column;
  rows.forEach((row, top) => {
    for (const left of mergedIn(row)) {
      if (left >= columns.length) continue;
      const cell = cellOf(row, left);
      const across = Math.min(cell.across ?? 1, columns.length - left);
      let down = 1;
      if (!standsAlone(table, top))
        while (
          down < (cell.down ?? 1) &&
          top + down < rows.length &&
          !standsAlone(table, top + down)
        )
          down++;
      if (across * down < 2) continue;
      const all: number[] = [];
      for (let i = 0; i < down; i++)
        for (let j = 0; j < across; j++) all.push(place(top + i, left + j));
      if (all.some((x) => cells.has(x))) continue;
      const span = { row: top, column: left, down, across };
      list.push(span);
      for (const x of all) cells.set(x, span);
    }
  });
  const keys = new Map<number, string>();
  for (const { row, column, down, across } of list)
    for (let i = 0; i < down; i++)
      keys.set(
        row + i,
        (keys.get(row + i) ?? "") + [column, across, down, i].join() + ";",
      );
  const spans = list.length
    ? {
        list,
        at: (row: number, column: number) => cells.get(place(row, column)),
        key: (row: number) => keys.get(row) ?? "",
      }
    : none;
  known.set(rows, { key, spans });
  return spans;
}
/** The rows and columns of a cell, which are several when it is merged. */
export function areaAt(table: TableData, row: number, column: number): Area {
  const span = spansOf(table).at(row, column);
  if (!span) return { top: row, bottom: row, left: column, right: column };
  return {
    ...{ top: span.row, bottom: span.row + span.down - 1 },
    ...{ left: span.column, right: span.column + span.across - 1 },
  };
}
/** Whether a cell lies under a merged one, so it holds and shows nothing. */
export function isCovered(table: TableData, row: number, column: number) {
  const span = spansOf(table).at(row, column);
  return !!span && (span.row !== row || span.column !== column);
}
/** Whether a subheader is one cell across the whole table. */
export const isTitle = (table: TableData, row: number) =>
  !!table.rows[row].sub &&
  (spansOf(table).at(row, 0)?.across ?? 1) === table.columns.length;
/** A row of a Markdown table. */
export const markdownRow = (texts: string[]) =>
  "| " +
  texts
    .map((x) => x.trim().replace(/\\/g, "\\\\").replace(/\|/g, "\\|"))
    .map((x) => x.replace(/\s*\n\s*/g, "<br>"))
    .join(" | ") +
  " |";
