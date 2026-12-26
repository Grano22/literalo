import type { CardColor, Label } from "../../../../packages/shared/board";
import { captionOf } from "./caption";
import { left } from "./pads";
import type { Box } from "./path";
import type { Boxed, Geometry } from "./pieces";
import type { Chosen } from "./reactions";
import { textWidth, type Face } from "./text";

/** The colors of labels: what lies behind the letters, and the letters. */
export const labelColors: Record<CardColor, [string, string]> = {
  gray: ["#e2e8e5", "#334640"],
  red: ["#ffd9dd", "#8a1a30"],
  orange: ["#ffe3c2", "#7a3b00"],
  yellow: ["#fff0a8", "#5c4700"],
  green: ["#c9f2dc", "#07553f"],
  blue: ["#d3e6ff", "#17458c"],
  purple: ["#e6dcff", "#4d2f8f"],
};
/** Something small on or below an object. Its place is that of the object. */
export type Mark = Box & {
  text: string;
  size: number;
  color: string;
  fill?: string;
  edge?: string;
  bold?: boolean;
  /** How far the letters are from the left. */
  inset: number;
  /** The reaction that a click adds or takes back. */
  emoji?: string;
};
type Loose = Omit<Mark, "x" | "y">;
const none: Mark[] = [];
const strong: Face = { bold: true };

/** Large objects have large marks, as large as their words. Frames have not. */
const unitOf = ({ type, width, height }: Boxed) =>
  type === "frame"
    ? 1
    : Math.min(3, Math.max(1, Math.min(width, height) / 180));
function clipped(text: string, width: number, size: number, face?: Face) {
  if (textWidth(text, size, face) <= width) return text;
  let end = text.length;
  while (end > 1 && textWidth(text.slice(0, end) + "…", size, face) > width)
    end--;
  return text.slice(0, end).trimEnd() + "…";
}
function pill({ text, color }: Label, unit: number, width: number): Loose {
  const size = 12 * unit;
  const inset = 7 * unit;
  const shown = clipped(text, width - inset * 2, size, strong);
  const [fill, letters] = labelColors[color];
  return {
    width: textWidth(shown, size, strong) + inset * 2,
    height: 19 * unit,
    text: shown,
    ...{ size, inset, fill, color: letters, bold: true },
  };
}
/** An emoji with the number of those who chose it. Own ones look different. */
function badge({ emoji, names, mine }: Chosen, unit: number): Loose {
  const size = 14 * unit;
  const inset = 8 * unit;
  const text = emoji + " " + names.length;
  return {
    width: textWidth(text, size, strong) + inset * 2,
    height: 26 * unit,
    ...{ text, size, inset, emoji, bold: true, color: "#17302a" },
    fill: mine ? "#dff3ee" : "#ffffff",
    edge: mine ? "#0f968b" : "#bccdc7",
  };
}
/** Lays marks side by side, and below each other when they need more room. */
export function flow(marks: Loose[], width: number, gap: number, most: number) {
  const placed: Mark[] = [];
  let [x, y, high, rest] = [0, 0, 0, 0];
  for (const mark of marks) {
    if (x && x + mark.width > width) [x, y] = [0, y + high + gap];
    if (rest || (placed.length && y + mark.height > most)) {
      rest++;
      continue;
    }
    placed.push({ ...mark, x, y });
    high = mark.height;
    x += mark.width + gap;
  }
  if (rest) {
    // The last one tells how many have no room.
    const last = placed.at(-1)!;
    last.text = "+" + (rest + 1);
    last.width =
      textWidth(last.text, last.size, { bold: last.bold }) + last.inset * 2;
  }
  return { placed, height: placed.length ? placed.at(-1)!.y + high : 0 };
}
/** What the object itself has: its labels, and its author when shown. */
function own(piece: Boxed, width: number, most: number) {
  const unit = unitOf(piece);
  // Cards show their labels by themselves.
  const labels = piece.type === "card" ? [] : (piece.labels ?? []);
  const gap = 4 * unit;
  const { placed, height } = flow(
    labels.map((x) => pill(x, unit, width)),
    width,
    gap,
    most,
  );
  if (!piece.signed || !piece.author) return { placed, height };
  const size = 11 * unit;
  const text = clipped(piece.author, width, size);
  const y = height && height + gap;
  const wide = textWidth(text, size);
  const color = "#40524d";
  placed.push({
    ...{ x: 0, y, width: wide, height: 15 * unit },
    ...{ text, size, color, inset: 0 },
  });
  return { placed, height: y + 15 * unit };
}
/** What lies in a note below its text. */
const inner = new WeakMap<Boxed, { marks: Mark[]; height: number }>();
function insideOf(piece: Boxed) {
  let found = inner.get(piece);
  if (!found) {
    const edge = 8 * unitOf(piece);
    const width = piece.width - edge * 2;
    const { placed, height } = own(piece, width, piece.height * 0.45);
    const top = piece.height - height - edge;
    for (const mark of placed) {
      mark.x += edge;
      mark.y += top;
    }
    inner.set(
      piece,
      (found = { marks: placed, height: height && height + edge }),
    );
  }
  return found;
}
const marked = (piece: Boxed) =>
  !!piece.labels?.length || (piece.signed && !!piece.author);
/** How much of a note its labels and its author take from the text. */
export const footOf = (piece: Boxed) =>
  piece.type === "note" && marked(piece) ? insideOf(piece).height : 0;
/** Everything small on or below an object. */
export function marksOf(
  piece: Boxed,
  geometry: Geometry,
  reactions: Chosen[] = [],
): Mark[] {
  if (!marked(piece) && !reactions.length) return none;
  const unit = unitOf(piece);
  const width = Math.max(piece.width, 140 * unit);
  let top = piece.height + 6 * unit;
  if (piece.type === "pad") top += Math.min(4, left(piece)) * 3;
  if ((piece.type === "icon" || piece.type === "image") && !piece.above) {
    const caption = captionOf(piece, geometry);
    if (caption) top += caption.height + 4;
  }
  const lowered = (marks: Mark[]) =>
    marks.map((mark) => ({ ...mark, y: mark.y + top }));
  const all: Mark[] = [];
  if (piece.type === "note") all.push(...insideOf(piece).marks);
  else {
    const { placed, height } = own(piece, width, Infinity);
    all.push(...lowered(placed));
    top += height && height + 6 * unit;
  }
  const badges = reactions.map((x) => badge(x, unit));
  all.push(...lowered(flow(badges, width, 5 * unit, Infinity).placed));
  return all;
}
