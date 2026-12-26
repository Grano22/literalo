import type { Box } from "./path";

const cell = 64;
/** Shapes that cover more cells are looked at in every search. */
const many = 256;
type Area = [left: number, top: number, right: number, bottom: number];
const area = ({ x, y, width, height }: Box): Area => [
  Math.floor(x / cell),
  Math.floor(y / cell),
  Math.floor((x + width) / cell),
  Math.floor((y + height) / cell),
];
const cells = ([left, top, right, bottom]: Area) =>
  (right - left + 1) * (bottom - top + 1);
const keyOf = (x: number, y: number) => (x + 32768) * 65536 + y + 32768;

/**
 * A spatial hash. It finds what is near a place without looking at all shapes,
 * and a change costs the same however many there are.
 */
export class Grid {
  private cells = new Map<number, Set<number>>();
  private large = new Set<number>();

  private each([left, top, right, bottom]: Area, run: (key: number) => void) {
    for (let x = left; x <= right; x++)
      for (let y = top; y <= bottom; y++) run(keyOf(x, y));
  }
  add(id: number, box: Box) {
    const covered = area(box);
    if (cells(covered) > many) return void this.large.add(id);
    this.each(covered, (key) => {
      const known = this.cells.get(key);
      if (known) known.add(id);
      else this.cells.set(key, new Set([id]));
    });
  }
  /** Needs the same box that was added. */
  remove(id: number, box: Box) {
    if (this.large.delete(id)) return;
    this.each(area(box), (key) => {
      const known = this.cells.get(key);
      if (known?.delete(id) && !known.size) this.cells.delete(key);
    });
  }
  /** Candidates only. Their boxes may still lie beside the searched one. */
  near(box: Box) {
    const found = new Set(this.large);
    const wanted = area(box);
    if (cells(wanted) > this.cells.size)
      for (const ids of this.cells.values())
        for (const id of ids) found.add(id);
    else
      this.each(wanted, (key) => {
        for (const id of this.cells.get(key) ?? []) found.add(id);
      });
    return found;
  }
}
