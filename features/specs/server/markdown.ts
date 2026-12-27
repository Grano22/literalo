/** An item of a list in a Markdown file, with the lines it covers. */
export type Entry = {
  start: number;
  /** After its own lines, and after everything nested in it. */
  end: number;
  last: number;
  indent: number;
  /** Bullet, box and number, up to the text. */
  lead: string;
  code?: string;
  text: string;
  done?: boolean;
  /** The headings above it, from the first to the closest. */
  headings: string[];
};
const itemPattern = /^(\s*)([-*+]|\d+[.)])(\s+)(\[[ xX]\]\s+)?(.*)$/;
const headingPattern = /^(#{1,6})\s+(.*?)\s*#*$/;
const codePattern =
  /^(\*\*)?((?:AC|FR|NFR|SC|REQ|US|TASK|CHK|T)-?\d{1,5})(?![–-]?\w)(?:\*\*)?[:.)]?(?:\*\*)?\s*(?:[—–-]\s+)?/;
const width = (space: string) => space.replace(/\t/g, "    ").length;

/** Text without formatting, to compare what is said and not how. */
export const plain = (text: string) =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`]|(?<!\w)_+|_+(?!\w)/g, "")
    .replace(/\s+/g, " ")
    .trim();
/** One line that stays one item, and hides nothing from its reader. */
export const oneLine = (text: string) =>
  text
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[\p{Cc}\s]+/gu, " ")
    .replace(/<!--/g, "&lt;!--")
    .trim();
/** Several lines that cannot begin a section of their own. */
export const paragraphs = (text: string) =>
  text
    .split("\n")
    .map(
      (line) =>
        /^ {0,8}/.exec(line)![0] +
        oneLine(line).replace(/^(#|```|~~~)/, "\\$1"),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Calls back for each line that is not code. */
function eachLine(
  lines: string[],
  run: (line: string, index: number, headings: string[]) => void,
) {
  let fence = "";
  const headings: string[] = [];
  lines.forEach((line, i) => {
    const mark = /^\s*(```+|~~~+)/.exec(line)?.[1];
    if (fence) {
      if (mark?.startsWith(fence)) fence = "";
      return;
    }
    if (mark) return void (fence = mark);
    const heading = headingPattern.exec(line);
    if (heading) {
      headings.length = heading[1].length - 1;
      headings.push(heading[2]);
    }
    run(
      line,
      i,
      [...headings].map((name) => name ?? ""),
    );
  });
}
export function entries(text: string): Entry[] {
  const lines = text.split("\n");
  const found: Entry[] = [];
  const plainLines = new Set<number>();
  eachLine(lines, (line, i, headings) => {
    plainLines.add(i);
    const match = itemPattern.exec(line);
    if (!match) return;
    const [, space, bullet, gap, box, rest] = match;
    const code = codePattern.exec(rest);
    // "**AC1 Name.** Text" is bold beyond the number.
    const open = code?.[1] && !code[0].slice(2).includes("**");
    found.push({
      ...{ start: i, end: i + 1, last: i + 1, indent: width(space) },
      lead:
        space +
        bullet +
        gap +
        (box ?? "") +
        (code?.[0] ?? "") +
        (open ? "\0" : ""),
      code: code?.[2],
      text: (open ? "**" : "") + rest.slice(code?.[0].length ?? 0),
      done: box ? /x/i.test(box) : undefined,
      headings,
    });
  });
  const starts = new Set(found.map(({ start }) => start));
  for (const entry of found) {
    const inside = (i: number) =>
      i < lines.length &&
      lines[i].trim() !== "" &&
      width(/^\s*/.exec(lines[i])![0]) > entry.indent;
    while (
      inside(entry.end) &&
      !starts.has(entry.end) &&
      plainLines.has(entry.end)
    )
      entry.text += " " + lines[entry.end++].trim();
    entry.last = entry.end;
    for (let i = entry.end; i < lines.length; i++)
      if (inside(i)) entry.last = i + 1;
      else if (lines[i].trim()) break;
  }
  return found;
}
export const cellsOf = (line: string) =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());

/** Replaces lines, if they still are what they were when it was planned. */
export function replaceLines(
  text: string,
  before: string[],
  after: string[],
): string | undefined {
  const lines = text.split("\n");
  const places = lines.flatMap((_, i) =>
    before.every((line, k) => lines[i + k] === line) ? [i] : [],
  );
  if (places.length !== 1) return;
  lines.splice(places[0], before.length, ...after);
  return lines.join("\n");
}
export const linesOf = (text: string, { start, end }: Entry) =>
  text.split("\n").slice(start, end);
/** Links lead nowhere outside of the repository, their names stay. */
export const unlinked = (text: string) =>
  text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");
/** New words, where those that did not change keep links and formatting. */
export function merged(old: string, words: string) {
  const next = words.split(" ");
  // Links, code and bold text are kept as a whole or not at all.
  const pieces = (
    old.match(/(?:!?\[[^\]]*\]\([^)]*\)|`[^`]*`|\*\*.+?\*\*|\S)+/g) ?? []
  ).map((raw) => ({ raw, words: plain(raw).split(" ") }));
  const before = pieces.flatMap((piece) => piece.words);
  const size = next.length + 1;
  const common = new Uint32Array((before.length + 1) * size);
  const equal = (i: number, k: number) => before[i] === plain(next[k]);
  for (let i = before.length - 1; i >= 0; i--)
    for (let k = next.length - 1; k >= 0; k--)
      common[i * size + k] = equal(i, k)
        ? common[(i + 1) * size + k + 1] + 1
        : Math.max(common[(i + 1) * size + k], common[i * size + k + 1]);
  const place = new Map<number, number>();
  for (let i = 0, k = 0; i < before.length && k < next.length;)
    if (equal(i, k)) place.set(i++, k++);
    else if (common[(i + 1) * size + k] >= common[i * size + k + 1]) i++;
    else k++;
  let at = 0;
  for (const piece of pieces) {
    const first = place.get(at);
    if (
      first !== undefined &&
      piece.words.every((_, i) => place.get(at + i) === first + i)
    )
      next.splice(
        first,
        piece.words.length,
        piece.raw,
        ...Array(piece.words.length - 1).fill(""),
      );
    at += piece.words.length;
  }
  return next.filter(Boolean).join(" ");
}
/** The item with another text. Its number, box and line width are kept. */
export function reworded(text: string, entry: Entry, words: string) {
  const old = linesOf(text, entry);
  const open = entry.lead.endsWith("\0");
  let next = merged(entry.text, oneLine(words));
  // "**AC1 Name.** Text" stays bold up to where it was.
  const named = open && next.startsWith("**");
  if (named) next = next.slice(2);
  const lead = !open
    ? entry.lead
    : named
      ? entry.lead.slice(0, -1)
      : entry.lead.slice(0, -1).trimEnd() + "** ";
  const whole = lead + next;
  if (old.length === 1) return [whole];
  const limit = Math.max(...old.map((line) => line.length), 60);
  const indent = /^\s*/.exec(old[1])![0];
  const lines = [""];
  // The lead has spaces that must stay.
  for (const word of whole.slice(lead.length).split(" ")) {
    const line = lines[lines.length - 1];
    const start = lines.length === 1 ? lead : indent;
    if (line && start.length + line.length + 1 + word.length > limit)
      lines.push(word);
    else lines[lines.length - 1] = line ? line + " " + word : word;
  }
  return lines.map((line, i) => (i ? indent : lead) + line);
}
export const ticked = (text: string, entry: Entry, done: boolean) => {
  const [first, ...rest] = linesOf(text, entry);
  return [first.replace(/\[[ xX]\]/, done ? "[x]" : "[ ]"), ...rest];
};
/** The lines of the section that a heading opens, without the heading. */
export function section(text: string, name: RegExp) {
  const lines = text.split("\n");
  let from = -1;
  let level = 0;
  let to = lines.length;
  eachLine(lines, (line, i) => {
    const heading = headingPattern.exec(line);
    if (!heading || to < lines.length) return;
    if (from < 0) {
      if (heading[1].length > 1 && name.test(heading[2])) {
        from = i + 1;
        level = heading[1].length;
      }
    } else if (heading[1].length <= level) to = i;
  });
  return from < 0
    ? undefined
    : { from, to, level, lines: lines.slice(from, to) };
}
/** Replaces what a section says, with empty lines around it. */
export function fillSection(text: string, name: RegExp, body: string) {
  const found = section(text, name);
  if (!found) return text;
  const lines = text.split("\n");
  const rest = lines.slice(found.to);
  lines.splice(found.from, lines.length, "", ...body.split("\n"), "", ...rest);
  return lines.join("\n").trimEnd() + "\n";
}
/** Adds an item after the last one of a section, or begins the list. */
export function appendItem(
  text: string,
  name: RegExp,
  item: string[],
  heading: string,
) {
  const found = section(text, name);
  const lines = text.trimEnd().split("\n");
  if (!found)
    return [...lines, "", "## " + heading, "", ...item, ""].join("\n");
  const inside = entries(text).filter(
    ({ start, indent }) => start >= found.from && start < found.to && !indent,
  );
  if (inside.length) lines.splice(inside[inside.length - 1].last, 0, ...item);
  else {
    let end = Math.min(found.to, lines.length);
    while (end > found.from && !lines[end - 1].trim()) end--;
    lines.splice(end, 0, "", ...item);
  }
  return lines.join("\n") + "\n";
}

/** A difference with two lines around each change. */
export function difference(before: string, after: string) {
  const a = before ? before.replace(/\n$/, "").split("\n") : [];
  const b = after ? after.replace(/\n$/, "").split("\n") : [];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  )
    tail++;
  const x = a.slice(head, a.length - tail);
  const y = b.slice(head, b.length - tail);
  const marked: string[] = a.slice(0, head).map((line) => "  " + line);
  if (x.length * y.length > 4_000_000)
    marked.push(
      ...x.map((line) => "- " + line),
      ...y.map((line) => "+ " + line),
    );
  else {
    const size = y.length + 1;
    const common = new Uint32Array((x.length + 1) * size);
    for (let i = x.length - 1; i >= 0; i--)
      for (let k = y.length - 1; k >= 0; k--)
        common[i * size + k] =
          x[i] === y[k]
            ? common[(i + 1) * size + k + 1] + 1
            : Math.max(common[(i + 1) * size + k], common[i * size + k + 1]);
    let i = 0;
    let k = 0;
    while (i < x.length || k < y.length)
      if (i < x.length && k < y.length && x[i] === y[k]) {
        marked.push("  " + x[i++]);
        k++;
      } else if (
        i < x.length &&
        (k === y.length ||
          common[(i + 1) * size + k] >= common[i * size + k + 1])
      )
        marked.push("- " + x[i++]);
      else marked.push("+ " + y[k++]);
  }
  marked.push(...a.slice(a.length - tail).map((line) => "  " + line));
  const near = marked.map((_, i) =>
    marked.slice(Math.max(0, i - 2), i + 3).some((line) => line[0] !== " "),
  );
  return marked
    .flatMap((line, i) =>
      near[i] ? [line] : near[i - 1] && near.includes(true, i) ? ["  …"] : [],
    )
    .join("\n");
}

const wordsOf = (text: string) =>
  new Set(
    plain(text)
      .toLowerCase()
      .match(/[\p{L}\p{N}]{3,}/gu),
  );
/** The one item whose words are nearly all in the text, if it is clear. */
export function closest<T extends { text: string }>(text: string, items: T[]) {
  const words = wordsOf(text);
  const scored = items
    .map((item) => {
      const own = [...wordsOf(item.text)];
      const shared = own.filter((word) => words.has(word)).length;
      return { item, score: own.length < 3 ? 0 : shared / own.length };
    })
    .sort((a, b) => b.score - a.score);
  const [best, next] = scored;
  return best?.score >= 0.6 && best.score - (next?.score ?? 0) >= 0.2
    ? best.item
    : undefined;
}
