import { inkOf, touches, type Shape } from "./drawing";
import { Grid } from "./grid";
import type { Box, Point } from "./path";

/** One shape before and after. Without `before` it is new, without `after` gone. */
export type Change = { before?: Shape; after?: Shape };
const overlap = (a: Box, b: Box) =>
  a.x <= b.x + b.width &&
  b.x <= a.x + a.width &&
  a.y <= b.y + b.height &&
  b.y <= a.y + a.height;

/**
 * The shapes of a drawing and their history. Steps keep only what they
 * changed, so their cost does not grow with the drawing. The ID of a shape is
 * also its place in the order.
 */
export class Scene {
  private shapes = new Map<number, { shape: Shape; box: Box }>();
  private grid = new Grid();
  private sorted?: Shape[];
  private past: Change[][] = [];
  private future: Change[][] = [];
  private last = 0;
  /** Receives the areas that look different now. */
  changed: (areas: Box[]) => void = () => {};

  get size() {
    return this.shapes.size;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  nextId() {
    return ++this.last;
  }
  get(id: number | null) {
    return id === null ? undefined : this.shapes.get(id)?.shape;
  }
  all() {
    return (this.sorted ??= [...this.shapes.values()]
      .map(({ shape }) => shape)
      .sort((a, b) => a.id - b.id));
  }
  /** What can be seen in an area, in drawing order. */
  within(box: Box) {
    const found: Shape[] = [];
    for (const id of this.grid.near(box)) {
      const entry = this.shapes.get(id)!;
      if (overlap(entry.box, box)) found.push(entry.shape);
    }
    return found.sort((a, b) => a.id - b.id);
  }
  /** The topmost shape at a point. */
  at(point: Point, slack = 0) {
    const box = {
      x: point.x - slack,
      y: point.y - slack,
      width: slack * 2,
      height: slack * 2,
    };
    return this.within(box).findLast((shape) => touches(shape, point, slack));
  }
  load(shapes: Shape[]) {
    this.apply([
      ...this.all().map((before) => ({ before })),
      ...shapes.map((after) => ({ after })),
    ]);
    this.past = [];
    this.future = [];
  }
  commit(changes: Change[]) {
    if (!changes.length) return;
    this.past.push(changes);
    if (this.past.length > 500) this.past.shift();
    this.future = [];
    this.apply(changes);
  }
  undo() {
    const step = this.past.pop();
    if (!step) return;
    this.future.push(step);
    this.apply(
      step.map(({ before, after }) => ({ before: after, after: before })),
    );
  }
  redo() {
    const step = this.future.pop();
    if (!step) return;
    this.past.push(step);
    this.apply(step);
  }
  private apply(changes: Change[]) {
    const areas: Box[] = [];
    for (const { before } of changes) {
      const old = before && this.shapes.get(before.id);
      if (!old) continue;
      this.grid.remove(old.shape.id, old.box);
      this.shapes.delete(old.shape.id);
      areas.push(old.box);
    }
    for (const { after } of changes) {
      if (!after) continue;
      const box = inkOf(after);
      this.shapes.set(after.id, { shape: after, box });
      this.grid.add(after.id, box);
      this.last = Math.max(this.last, after.id);
      areas.push(box);
    }
    this.sorted = undefined;
    this.changed(areas);
  }
}
