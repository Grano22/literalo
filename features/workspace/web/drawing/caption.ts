import type { Box } from "./path";
import type { Geometry, Of } from "./pieces";
import { lineHeight, textWidth } from "./text";

export type Picture = Of<"icon"> | Of<"image"> | Of<"pdf">;
/** What is chosen for the caption of a picture. */
export type Caption = Pick<Picture, "ribbon" | "above" | "bare">;
/** The room around the words of a ribbon. */
const [side, edge] = [10, 5];

/** How wide a caption may get before it breaks. */
export const captionSpace = ({ type, width }: Picture) =>
  Math.max(110, type === "icon" ? width * 1.7 : width);
/** Where the caption of a picture is, with its ribbon. */
export function captionOf(
  piece: Picture,
  { text, size }: Pick<Geometry, "text" | "size">,
  /** An empty one, to write in it. */
  lines = text.length,
): Box | undefined {
  if (!lines) return;
  const wide = Math.max(0, ...text.map((x) => textWidth(x, size, piece)));
  const ribbon = !!piece.ribbon;
  // At least as wide as the picture, so it looks like a part of it.
  const width = ribbon ? Math.max(wide + side * 2, piece.width) : wide;
  const height = lines * size * lineHeight + (ribbon ? edge * 2 : 0);
  const y = piece.above ? -6 - height : piece.height + 6;
  return { x: (piece.width - width) / 2, y, width, height };
}
export const roundness = 6;
