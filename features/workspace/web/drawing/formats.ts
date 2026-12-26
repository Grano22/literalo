import type { Box } from "./path";

/** Sizes a picture can be made for. The names are translated by the page. */
export type Format = {
  id: string;
  width: number;
  height: number;
  /** The part of the shorter side that should stay free at the edges. */
  free?: number;
};
export const formats: Format[] = [
  { id: "Logo", width: 1200, height: 600, free: 0.1 },
  { id: "Icon", width: 512, height: 512, free: 0.08 },
  { id: "App icon", width: 1024, height: 1024, free: 0.1 },
  { id: "Diagram", width: 1600, height: 900 },
  { id: "Slide", width: 1920, height: 1080 },
  { id: "Social preview", width: 1200, height: 630, free: 0.06 },
  { id: "Banner", width: 1600, height: 400 },
  { id: "A4 portrait", width: 794, height: 1123 },
  { id: "A4 landscape", width: 1123, height: 794 },
  { id: "Phone screen", width: 390, height: 844 },
  { id: "Desktop screen", width: 1440, height: 900 },
];
/**
 * Where a format lies on the board. A larger scale takes in more of the board,
 * while the saved picture keeps the size of the format.
 */
export type Region = { x: number; y: number; scale: number };
export const boundaryOf = (
  { width, height }: Format,
  { x, y, scale }: Region,
): Box => ({ x, y, width: width * scale, height: height * scale });
/** Puts a format around a drawing, so nothing is cut off. */
export function around({ width, height, free = 0.04 }: Format, box: Box) {
  const edge = Math.min(width, height) * free * 2;
  const scale = Math.max(
    1,
    box.width / (width - edge),
    box.height / (height - edge),
  );
  return {
    x: box.x + (box.width - width * scale) / 2,
    y: box.y + (box.height - height * scale) / 2,
    scale,
  };
}
export const formatOf = (id?: string) => formats.find((x) => x.id === id);
