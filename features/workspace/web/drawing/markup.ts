import { familyOf } from "./fonts";
import { lineHeight, type Align, type Drawn } from "./text";

/** Parts of SVG files that several kinds of pieces need. */
export const dashes = { dashed: [3, 2.4], dotted: [0.01, 2] };
export const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
export const round = (value: number) => Math.round(value * 100) / 100;
export function wordMarkup(
  { text, size }: { text: string[]; size: number },
  x: number,
  middle: number,
  color: string,
  align: Align = "center",
  { font, bold, italic, underline, strike }: Drawn = {},
) {
  if (!text.length) return "";
  const step = size * lineHeight;
  const top = middle - (text.length * step) / 2 + step * 0.77;
  const start = `x="${round(x)}" y="${round(top)}"`;
  const lines = text.map(
    (line, i) =>
      `<tspan x="${round(x)}" y="${round(top + i * step)}">${escape(line)}</tspan>`,
  );
  const anchor = { left: "start", center: "middle", right: "end" }[align];
  const face =
    (font ? ` font-family="${familyOf(font)}"` : "") +
    (bold ? ' font-weight="700"' : "") +
    (italic ? ' font-style="italic"' : "") +
    (underline || strike
      ? ` text-decoration="${[underline && "underline", strike && "line-through"].filter(Boolean).join(" ")}"`
      : "");
  if (text.length === 1)
    return `<text ${start} font-size="${round(size)}" fill="${color}"${anchor === "start" ? "" : ` text-anchor="${anchor}"`}${face}>${escape(text[0])}</text>`;
  return `<text font-size="${round(size)}" fill="${color}" text-anchor="${anchor}"${face}>${lines.join("")}</text>`;
}
