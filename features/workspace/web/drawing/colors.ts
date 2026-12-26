export const inkColor = "#17302a";
const parts = (color: string) =>
  [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
/** White or dark, whatever can be read on a color. */
export function readable(fill?: string) {
  if (!fill) return inkColor;
  const [r, g, b] = parts(fill);
  return r * 0.299 + g * 0.587 + b * 0.114 < 140 ? "#ffffff" : inkColor;
}
/** A part of a color on white. */
export const mix = (color: string, part: number) =>
  "#" +
  parts(color)
    .map((x) =>
      Math.round(255 - (255 - x) * part)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
