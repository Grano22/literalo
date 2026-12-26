import { familyOf, system } from "./fonts";

/** Breaks text into lines, the same way on the board and in saved files. */
export const lineHeight = 1.25;
export type Align = "left" | "center" | "right";
export type Vertical = "top" | "middle" | "bottom";
export type Face = { font?: string; bold?: boolean; italic?: boolean };
/** Lines through and below text, which take no room. */
export type Drawn = Face & { underline?: boolean; strike?: boolean };
/** Where they are, from the foot of the letters, and how thick, by the size. */
export const underlined = { underline: 0.1, strike: -0.27, thick: 0.065 };
/** The font as a canvas and CSS name it. */
export const faceOf = ({ font, bold, italic }: Face, size: number) =>
  `${italic ? "italic " : ""}${bold ? "700 " : ""}${size}px ${familyOf(font)}`;
export { system };
const ruler =
  typeof OffscreenCanvas === "undefined"
    ? null
    : new OffscreenCanvas(1, 1).getContext("2d");
/** Widths by face and then by text, measured near the size they are used in. */
const widths = new Map<string, Map<string, number>>();
export const forgetWidths = () => widths.clear();
const plain: Face = {};
export function textWidth(text: string, size: number, face = plain) {
  // System fonts set small letters wider, so those are measured as they are.
  const near = size < 40 ? Math.max(4, Math.round(size)) : 100;
  const key = faceOf(face, near);
  let known = widths.get(key);
  if (!known) widths.set(key, (known = new Map()));
  let width = known.get(text);
  if (width === undefined) {
    if (ruler) ruler.font = key;
    width = ruler?.measureText(text).width ?? text.length * near * 0.56;
    // Large boards hold thousands of texts, and all are asked for again.
    if (known.size > 50_000) known.clear();
    known.set(text, width);
  }
  return (width * size) / near;
}
export function wrap(text: string, width: number, size: number, face = plain) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    // Most texts are short, so nothing has to be broken.
    const whole = paragraph.trimEnd();
    if (textWidth(whole, size, face) <= width) {
      lines.push(whole);
      continue;
    }
    let line = "";
    for (let word of paragraph.split(/(?<= )/)) {
      if (line && textWidth(line + word.trimEnd(), size, face) > width) {
        lines.push(line.trimEnd());
        line = "";
      }
      // A word that is longer than the line is cut.
      while (word.length > 1 && textWidth(word.trimEnd(), size, face) > width) {
        let end = word.length - 1;
        while (end > 1 && textWidth(word.slice(0, end), size, face) > width)
          end--;
        lines.push(word.slice(0, end));
        word = word.slice(end);
      }
      line += word;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
/** The largest size at which a text still fits. */
export function largest(
  text: string,
  width: number,
  height: number,
  face = plain,
) {
  let [low, high] = [4, Math.max(4, Math.min(width, height) / 2.6)];
  while (high - low > 0.5) {
    const size = (low + high) / 2;
    const lines = wrap(text, width, size, face);
    const whole = text
      .split(/\s+/)
      .every((word) => textWidth(word, size, face) <= width);
    if (whole && lines.length * size * lineHeight <= height) low = size;
    else high = size;
  }
  return low;
}
