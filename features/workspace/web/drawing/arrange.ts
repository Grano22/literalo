import { wordsOfTable } from "../../../../packages/shared/table";
import type { Point } from "./path";
import type { Piece } from "./pieces";

/** What objects can be clustered by. */
export const ways = ["color", "font", "author", "label", "words"] as const;
export type By = (typeof ways)[number];
type Size = { width: number; height: number };

/** Lays boxes in rows that are about as many as the columns. */
export function inGrid(
  boxes: Size[],
  gap: number,
  columns = 0,
  /** The gap between rows. */
  below = gap,
) {
  columns ||= Math.ceil(Math.sqrt(boxes.length));
  const wide: number[] = [];
  const high: number[] = [];
  boxes.forEach(({ width, height }, i) => {
    const [column, row] = [i % columns, Math.floor(i / columns)];
    wide[column] = Math.max(wide[column] ?? 0, width);
    high[row] = Math.max(high[row] ?? 0, height);
  });
  const starts = (sizes: number[], gap: number) => {
    let at = 0;
    return sizes.map((size) => (at += size + gap) - size - gap);
  };
  const [lefts, tops] = [starts(wide, gap), starts(high, below)];
  const places = boxes.map((_, i): Point => ({
    x: lefts[i % columns],
    y: tops[Math.floor(i / columns)],
  }));
  const whole = (at: number[], sizes: number[]) =>
    at.length ? at.at(-1)! + sizes.at(-1)! : 0;
  return { places, width: whole(lefts, wide), height: whole(tops, high) };
}
/** All words of an object. */
export function wordsIn(piece: Piece) {
  const more =
    piece.type === "card"
      ? [piece.body, piece.status, ...(piece.tags ?? [])]
      : piece.type === "pad"
        ? piece.notes
        : piece.type === "mind"
          ? piece.topics.map(({ text }) => text)
          : piece.type === "table"
            ? wordsOfTable(piece)
            : [];
  return [piece.text, ...more].filter(Boolean).join("\n").toLowerCase();
}
/** The cluster an object belongs to. Empty when it has nothing of the kind. */
function keyOf(piece: Piece, by: By, fragments: string[]): string {
  if (piece.type === "link") return "";
  if (by === "author") return piece.author ?? "";
  if (by === "label") return piece.labels?.[0]?.text ?? "";
  if (by === "font") return ("font" in piece && piece.font) || "";
  if (by === "color") {
    const { fill, tile, color } = piece as {
      [K in "fill" | "tile" | "color"]?: string;
    };
    return (fill ?? tile ?? color ?? "").toLowerCase();
  }
  const text = wordsIn(piece);
  return fragments.find((x) => text.includes(x.toLowerCase())) ?? "";
}
/**
 * Sorts objects by what they have in common. Each unit is one object, or a
 * group that stays together. Large clusters come first, and the rest is last.
 */
export function clustersOf(
  units: Piece[][],
  by: By,
  fragments: string[] = [],
  /** A piece with what its ticket says now. */
  says = (piece: Piece) => piece,
) {
  const found = new Map<string, Piece[][]>();
  for (const unit of units) {
    let key = "";
    for (const piece of unit) key ||= keyOf(says(piece), by, fragments);
    const known = found.get(key);
    if (known) known.push(unit);
    else found.set(key, [unit]);
  }
  const place = ([key, { length }]: [string, Piece[][]]) =>
    !key ? Infinity : by === "words" ? fragments.indexOf(key) : -length;
  return [...found].sort((a, b) => {
    const [one, other] = [place(a), place(b)];
    return one === other ? 0 : one - other;
  });
}
/** Words that several objects share, to begin with. */
export function sharedWords(pieces: Piece[], most = 4) {
  const counts = new Map<string, number>();
  for (const piece of pieces)
    for (const word of new Set(wordsIn(piece).match(/\p{L}{4,}/gu)))
      counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts]
    .filter(([, count]) => count > 1 && count < pieces.length)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, most)
    .map(([word]) => word);
}
