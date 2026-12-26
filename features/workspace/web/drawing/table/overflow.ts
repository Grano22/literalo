import type { longTexts } from "../../../../../packages/shared/table";
import { textWidth, wrap, type Face } from "../text";

export type Long = (typeof longTexts)[number];
/** The smallest part of its size that text gets to fit into one line. */
const least = 0.4;

/** As many letters as fit, at least one and never half of a sign. */
function fitting(text: string, width: number, size: number, face: Face) {
  let [low, high] = [1, text.length];
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (textWidth(text.slice(0, middle), size, face) <= width) low = middle;
    else high = middle - 1;
  }
  const code = text.charCodeAt(low - 1);
  const half = code >= 0xd800 && code < 0xdc00;
  return half ? (low > 1 ? low - 1 : 2) : low;
}
function broken(text: string, width: number, size: number, face: Face) {
  const lines: string[] = [];
  for (let rest of text.split("\n")) {
    rest = rest.trimEnd();
    while (textWidth(rest, size, face) > width && rest.length > 1) {
      const end = fitting(rest, width, size, face);
      if (end >= rest.length) break;
      lines.push(rest.slice(0, end).trimEnd());
      rest = rest.slice(end).trimStart();
    }
    lines.push(rest);
  }
  return lines;
}
export const isShort = (long: Long) => long === "trim" || long === "cut";
/** The lines of a text in a box, and the size that its letters get there. */
export function fold(
  text: string,
  width: number,
  size: number,
  face: Face,
  long: Long = "wrap",
  /** How many lines trimmed text may have. */
  most = 1,
): { lines: string[]; size: number } {
  if (long === "break") return { lines: broken(text, width, size, face), size };
  if (long === "shrink") {
    const widths = text.split("\n").map((x) => textWidth(x, size, face));
    const by = Math.min(1, Math.max(least, width / Math.max(1, ...widths)));
    // A bit less, because widths do not follow the size exactly.
    const small = by < 1 ? size * by * 0.99 : size;
    return { lines: wrap(text, width, small, face), size: small };
  }
  const lines = wrap(text, width, size, face);
  if (long === "wrap" || lines.length <= most) return { lines, size };
  const rest = lines.slice(most - 1).join(" ");
  // Lines that people made themselves may still have room beside each other.
  if (textWidth(rest, size, face) <= width)
    return { lines: [...lines.slice(0, most - 1), rest], size };
  const sign = long === "trim" ? "…" : "";
  const room = width - (sign ? textWidth(sign, size, face) : 0);
  const last =
    textWidth(rest, size, face) <= room
      ? rest
      : rest.slice(0, fitting(rest, room, size, face));
  return { lines: [...lines.slice(0, most - 1), last.trimEnd() + sign], size };
}
