import {
  markdownRow,
  mostColumns,
  mostLetters,
  mostRows,
  textsOf,
  type TableData,
} from "../../../../../packages/shared/table";

/** Reads rows with quotes around cells that hold separators or line breaks. */
function separated(text: string, by: string) {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const end = () => {
    rows.at(-1)!.push(cell);
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === by) end();
    else if (c === "\n") {
      end();
      rows.push([]);
    } else cell += c;
  }
  end();
  return rows;
}
function fromMarkdown(lines: string[]) {
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\||(?<!\\)\|$/g, "")
      .split(/(?<!\\)\|/)
      .map((x) =>
        x
          .trim()
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/\\([\\|])/g, "$1"),
      );
  const [head, , ...rest] = lines;
  return [head, ...rest].map(cells);
}
const isRule = (line = "") =>
  /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line);
/** Commas can also be a part of a text, so more of the same count is needed. */
function separatorOf(lines: string[]) {
  for (const by of ["\t", ";", ","]) {
    const counts = lines.map((x) => x.split(by).length);
    if (
      counts[0] > 1 &&
      counts.filter((x) => x === counts[0]).length > counts.length / 2
    )
      return by;
  }
}
export type Read = { rows: string[][]; head: boolean };
/** The cells in a text that was copied, or nothing when it holds no table. */
export function readTable(text: string, given?: string): Read | undefined {
  const clean = text.replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, "");
  if (!clean) return;
  const lines = clean.split("\n");
  const markdown =
    lines.length > 1 && lines[0].includes("|") && isRule(lines[1]);
  let rows: string[][];
  if (markdown) rows = fromMarkdown(lines.filter((x) => x.trim()));
  else {
    const by = given ?? separatorOf(lines.filter((x) => x.trim()));
    if (!by) return;
    rows = separated(clean, by).filter((row) => row.some((x) => x.trim()));
  }
  if (!rows.length) return;
  const cut = rows
    .slice(0, mostRows)
    .map((row) =>
      row.slice(0, mostColumns).map((x) => x.slice(0, mostLetters)),
    );
  return { rows: cut, head: markdown };
}
/** Whether copied text comes from a table, and not from a list or code. */
export function isTable(text: string) {
  const lines = text.replace(/\r\n?/g, "\n").trimEnd().split("\n");
  if (lines.length > 1 && lines[0].includes("|") && isRule(lines[1]))
    return true;
  // Code is indented with tabs, and its lines have different ones.
  if (!lines[0].includes("\t") || lines.every((x) => x.startsWith("\t")))
    return false;
  const rows = separated(lines.join("\n"), "\t");
  return rows.every((x) => x.length === rows[0].length);
}
/** Copied cells, as spreadsheets understand them. */
export const toTabs = (rows: string[][]) =>
  rows
    .map((row) =>
      row
        .map((x) => (/["\n\t]/.test(x) ? `"${x.replaceAll('"', '""')}"` : x))
        .join("\t"),
    )
    .join("\n");
export function toMarkdown(table: TableData) {
  const { length } = table.columns;
  const rows = table.rows.map((row) => {
    const texts = textsOf(row, length);
    return row.section
      ? [texts[0] && `**${texts[0]}**`, ...Array<string>(length - 1).fill("")]
      : texts;
  });
  // Markdown has no table without a header.
  const head = table.head ? rows.shift()! : Array<string>(length).fill("");
  const marks = { left: ":--", center: ":-:", right: "--:" };
  const rule = table.columns.map(({ align }) => (align ? marks[align] : "---"));
  return [
    markdownRow(head),
    `| ${rule.join(" | ")} |`,
    ...rows.map(markdownRow),
  ].join("\n");
}
