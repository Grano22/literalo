import { z } from "zod";

// Tables on a board, for the page that draws them and for agents that read them.

export const mostRows = 1000;
export const mostColumns = 50;
export const mostLetters = 2000;
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const on = z.literal(true).optional();
const align = z.enum(["left", "center", "right"]).optional();
const words = z.string().max(mostLetters);
/** Cells without a look of their own are only text, because most are. */
const cell = z.union([
  words,
  z.strictObject({
    text: words,
    fill: color.optional(),
    color: color.optional(),
    bold: on,
    italic: on,
    align,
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
        align,
        fill: color.optional(),
        /** A strong line after it. */
        rule: on,
      }),
    )
    .min(1)
    .max(mostColumns),
  rows: z
    .array(
      z.strictObject({
        cells: z.array(cell).max(mostColumns),
        /** Rows are never lower than their text. */
        height: z.number().min(1).max(1e5).optional(),
        fill: color.optional(),
        rule: on,
        /** Only its first cell is shown, across the whole table. */
        section: on,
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
  row.section
    ? [cellOf(row, 0).text]
    : Array.from({ length: columns }, (_, i) => cellOf(row, i).text);
/** Everything that is written in a table. */
export const wordsOfTable = ({ rows, columns }: TableData) =>
  rows.flatMap((row) => textsOf(row, columns.length)).filter(Boolean);
/** The rows that can be moved and sorted: from the first to before the last. */
export const bodyOf = ({ head, foot, rows }: TableData) => {
  const from = head && rows.length > 1 ? 1 : 0;
  const to = foot && rows.length - from > 1 ? rows.length - 1 : rows.length;
  return { from, to };
};
/** A row of a Markdown table. */
export const markdownRow = (texts: string[]) =>
  "| " +
  texts
    .map((x) => x.trim().replace(/\\/g, "\\\\").replace(/\|/g, "\\|"))
    .map((x) => x.replace(/\s*\n\s*/g, "<br>"))
    .join(" | ") +
  " |";
