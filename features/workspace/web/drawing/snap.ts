import type { Box } from "./path";

/** A line shown while something snaps to others. */
export type Guide = { from: [number, number]; to: [number, number] };
type Mark = { at: number; from: number; to: number };
const marks = (boxes: Box[], across: boolean): Mark[] =>
  boxes
    .flatMap(({ x, y, width, height }) => {
      const [start, size, from, to] = across
        ? [x, width, y, y + height]
        : [y, height, x, x + width];
      return [0, 0.5, 1].map((part) => ({ at: start + size * part, from, to }));
    })
    .sort((a, b) => a.at - b.at);
/** Finds the nearest mark in a sorted list. */
function nearest(list: Mark[], value: number) {
  let [low, high] = [0, list.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (list[middle].at < value) low = middle + 1;
    else high = middle;
  }
  const [a, b] = [list[low - 1], list[low]];
  if (!a || !b) return a ?? b;
  return value - a.at < b.at - value ? a : b;
}

/**
 * Pulls a moving box to the edges and centers of the others. The places are
 * sorted once when the move starts, so each step only searches them.
 */
export class Snap {
  private marks: [Mark[], Mark[]];
  constructor(
    others: Box[],
    private grid = 0,
  ) {
    this.marks = [marks(others, true), marks(others, false)];
  }
  /** `parts` are the edges that move, such as only the right one. */
  move(box: Box, by: number, parts = { x: [0, 0.5, 1], y: [0, 0.5, 1] }) {
    const guides: Guide[] = [];
    const shift = { x: 0, y: 0 };
    for (const axis of ["x", "y"] as const) {
      const across = axis === "x";
      const size = across ? box.width : box.height;
      let best: { mark: Mark; off: number } | undefined;
      for (const part of parts[axis]) {
        const at = box[axis] + size * part;
        const mark = nearest(this.marks[across ? 0 : 1], at);
        if (!mark) continue;
        const off = mark.at - at;
        if (Math.abs(off) < Math.min(by, Math.abs(best?.off ?? by)))
          best = { mark, off };
      }
      if (best) {
        shift[axis] = best.off;
        const { at, from, to } = best.mark;
        const start = across ? box.y : box.x;
        const low = Math.min(from, start);
        const high = Math.max(to, start + (across ? box.height : box.width));
        guides.push(
          across
            ? { from: [at, low], to: [at, high] }
            : { from: [low, at], to: [high, at] },
        );
      } else if (this.grid && parts[axis].length) {
        const part = parts[axis].includes(0) ? 0 : 1;
        const at = box[axis] + size * part;
        shift[axis] = Math.round(at / this.grid) * this.grid - at;
      }
    }
    return { ...shift, guides };
  }
}
