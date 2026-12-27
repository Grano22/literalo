// Search in the text of a page. What a person types is compared with the words
// that are seen, however the PDF has cut them into pieces.

export type Wanted = {
  text: string;
  case?: boolean;
  words?: boolean;
  accents?: boolean;
};
/** A piece of text, and whether a line ends after it. */
export type Part = { str: string; hasEOL?: boolean };
/** A place in the text of a part. */
type Spot = { part: number; at: number };
export type Match = { from: Spot; to: Spot };
type Text = { text: string; spots: Spot[] };

/** Letters that are not a letter with a sign, so Unicode does not split them. */
const plain: Record<string, string> = {
  ...{ ł: "l", Ł: "L", ø: "o", Ø: "O", đ: "d", Đ: "D", ı: "i" },
  ...{ ß: "ss", æ: "ae", Æ: "AE", œ: "oe", Œ: "OE" },
};
function simple(letter: string, wanted: Wanted) {
  // Two letters that were set as one, and wide or narrow forms.
  let text = letter.normalize("NFKC");
  if (!wanted.accents)
    text = [...text.normalize("NFD").replace(/\p{M}/gu, "")]
      .map((x) => plain[x] ?? x)
      .join("");
  if (!wanted.case) text = text.toLowerCase();
  return text.replace(/[‘’‛]/g, "'").replace(/[“”„]/g, '"');
}
/** Joins the parts, with one space for any gap, and remembers their places. */
function join(parts: Part[], wanted: Wanted): Text {
  let text = "";
  const spots: Spot[] = [];
  let split = false;
  const add = (letters: string, spot: Spot) => {
    for (const letter of letters) {
      if (/\s/.test(letter)) {
        if (!text || text.endsWith(" ")) continue;
        text += " ";
      } else text += letter;
      // Places count in units of the text, as a letter may have two.
      while (spots.length < text.length) spots.push(spot);
    }
  };
  parts.forEach(({ str, hasEOL }, part) => {
    // The end of a line often is a part of its own.
    const next = parts[part + 1];
    const ends = hasEOL || (next?.hasEOL && !next.str);
    let at = 0;
    // A letter stays together with the signs that follow it.
    for (const letter of str.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []) {
      const last = at + letter.length === str.length;
      // A word that goes on in the next line is one word.
      split =
        /^[-\u00ad\u2010]$/.test(letter) &&
        last &&
        !!ends &&
        /\p{L}$/u.test(text);
      if (!split) add(simple(letter, wanted), { part, at });
      at += letter.length;
    }
    if (hasEOL && !split) add(" ", { part, at });
  });
  return { text, spots };
}
const inWord = (letter = "") => /[\p{L}\p{N}_]/u.test(letter);
/** All places of the wanted words on a page. */
export function find(parts: Part[], wanted: Wanted): Match[] {
  const query = join([{ str: wanted.text.trim() }], wanted).text;
  if (!query) return [];
  const { text, spots } = join(parts, wanted);
  const found: Match[] = [];
  for (let i = text.indexOf(query); i >= 0; i = text.indexOf(query, i + 1)) {
    const end = i + query.length;
    if (wanted.words) {
      const opens = inWord(query[0]) && inWord(text[i - 1]);
      const closes = inWord(query.at(-1)) && inWord(text[end]);
      if (opens || closes) continue;
    }
    const last = spots[end - 1];
    const { str } = parts[last.part];
    const [letter = ""] = /^\P{M}\p{M}*/u.exec(str.slice(last.at)) ?? [];
    const to = { part: last.part, at: last.at + (letter.length || 1) };
    found.push({ from: spots[i], to });
    i = end - 1;
  }
  return found;
}
/** Pages such as "2-5, 9", in this order and each once. */
export function pagesIn(text: string, count: number): number[] | undefined {
  const pages = new Set<number>();
  for (const part of text.split(/[,;]/)) {
    if (!part.trim()) continue;
    const [, first, dash, second] =
      /^\s*(\d*)\s*([-–])?\s*(\d*)\s*$/.exec(part) ?? [];
    if (!first && !second) return;
    if (!dash && second) return;
    const from = Number(first || 1);
    const to = dash ? Number(second || count) : from;
    if (!from || from > to || to > count) return;
    for (let page = from; page <= to; page++) pages.add(page);
  }
  return pages.size ? [...pages] : undefined;
}
