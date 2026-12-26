import { Grid } from "./grid";
import { boundsOf, cornersOf, overlap, type Box, type Point } from "./path";
import { marksOf, type Mark } from "./marks";
import type { Chosen } from "./reactions";
import {
  forget,
  inkOf,
  markBox,
  outerOf,
  resolve,
  toLocal,
  touches,
  type Boxed,
  type Geometry,
  type Piece,
} from "./pieces";

/** One piece before and after. Without `before` it is new, without `after` gone. */
type Change = { before?: Piece; after?: Piece };
type Entry = { piece: Piece; geometry: Geometry; marks: Mark[]; ink: Box };
const byOrder = (a: Piece, b: Piece) => a.z - b.z || a.id - b.id;

/**
 * The pieces of a board and their history. Steps keep only what they changed,
 * so their cost does not grow with the board. Links are indexed by the pieces
 * they hold on to, so only they are computed again when one moves.
 */
export class Scene {
  private entries = new Map<number, Entry>();
  private links = new Map<number, Set<number>>();
  private grid = new Grid();
  private sorted?: Piece[];
  private past: Change[][] = [];
  private future: Change[][] = [];
  /** What the open step has changed so far, as it was before. */
  private open = new Map<number, Piece | undefined>();
  private last = 0;
  private highest = 0;
  private lowest = 0;
  private reactions = new Map<number, Chosen[]>();
  /** Who adds what is new. */
  author = "";
  /** Receives the areas that look different now. */
  changed: (areas: Box[]) => void = () => {};

  get size() {
    return this.entries.size;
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
  above() {
    return ++this.highest;
  }
  below() {
    return --this.lowest;
  }
  get = (id?: number | null) => this.entries.get(id ?? 0)?.piece;
  geometry(id: number) {
    return this.entries.get(id)!.geometry;
  }
  /** Shows other reactions. Only pieces with a difference are painted. */
  react(next: Map<number, Chosen[]>) {
    const before = this.reactions;
    this.reactions = next;
    const same = (id: number) =>
      JSON.stringify(before.get(id)) === JSON.stringify(next.get(id));
    const pieces = [...new Set([...before.keys(), ...next.keys()])].flatMap(
      (id) => (same(id) ? [] : (this.get(id) ?? [])),
    );
    if (pieces.length) this.apply(pieces, []);
    // A deleted piece keeps its reactions, so no new one may get its number.
    for (const id of next.keys()) this.last = Math.max(this.last, id);
  }
  reactionsOf(id: number) {
    return this.reactions.get(id) ?? [];
  }
  /** The reaction at a point, unless another piece covers it. */
  reactionAt(point: Point) {
    const box = { ...point, width: 0, height: 0 };
    for (const piece of this.within(box).reverse()) {
      if (piece.type === "link") continue;
      const { x, y } = toLocal(piece, point);
      const mark = this.marks(piece.id).find(
        (it) =>
          it.emoji &&
          x >= it.x &&
          y >= it.y &&
          x <= it.x + it.width &&
          y <= it.y + it.height,
      );
      if (mark) return { id: piece.id, emoji: mark.emoji! };
      if (touches(piece, this.geometry(piece.id), point, 0) === 2) return;
    }
  }
  /** What is on or below a piece, such as its labels. */
  marks(id: number) {
    return this.entries.get(id)!.marks;
  }
  all() {
    return (this.sorted ??= [...this.entries.values()]
      .map(({ piece }) => piece)
      .sort(byOrder));
  }
  linksOf(id: number) {
    return this.links.get(id) ?? [];
  }
  /** What can be seen in an area, in drawing order. */
  within(box: Box) {
    const found: Piece[] = [];
    for (const id of this.grid.near(box)) {
      const { piece, ink } = this.entries.get(id)!;
      if (overlap(ink, box)) found.push(piece);
    }
    return found.sort(byOrder);
  }
  /**
   * The piece a point means. What is visible there wins, then the smallest
   * piece with an empty inside, so a large outline does not hide the others.
   */
  at(
    { x, y }: Point,
    slack = 0,
    wanted: (piece: Piece) => boolean = () => true,
    exact = false,
  ) {
    const box = {
      x: x - slack,
      y: y - slack,
      width: slack * 2,
      height: slack * 2,
    };
    let weak: Piece | undefined;
    let least = Infinity;
    for (const piece of this.within(box).reverse()) {
      if (!wanted(piece)) continue;
      const how = touches(piece, this.geometry(piece.id), { x, y }, slack);
      if (how === 2) return piece;
      if (how === 1 && !exact && piece.type !== "link") {
        const size = piece.width * piece.height;
        if (size < least) [weak, least] = [piece, size];
      }
    }
    return weak;
  }
  /** The straight box around some pieces. */
  bounds(pieces: Piece[]) {
    return boundsOf(
      pieces.flatMap((piece) =>
        cornersOf(
          piece.type === "link"
            ? boundsOf(this.geometry(piece.id).lines.flat())
            : outerOf(piece),
        ),
      ),
    );
  }
  /** The same with what is below the pieces, which needs room as well. */
  whole(pieces: Piece[]) {
    const boxes = pieces.flatMap((piece) => {
      const marks = piece.type === "link" ? [] : this.marks(piece.id);
      return marks.length ? markBox(piece as Boxed, marks) : [];
    });
    return boundsOf([this.bounds(pieces), ...boxes].flatMap(cornersOf));
  }
  load(pieces: Piece[]) {
    this.apply(
      pieces,
      this.all().map(({ id }) => id),
    );
    this.past = [];
    this.future = [];
    this.open.clear();
  }
  /** Changes the board within the open step, such as while something moves. */
  live(put: Piece[], drop: number[] = []) {
    for (const id of [...drop, ...put.map((piece) => piece.id)])
      if (!this.open.has(id)) this.open.set(id, this.get(id));
    this.apply(put, drop);
  }
  /** A change that nobody made by hand, so it cannot be undone. */
  adjust(piece: Piece) {
    this.apply([piece], []);
  }
  /** For what changed without the piece, such as a text being edited. */
  repaint(id: number) {
    const entry = this.entries.get(id);
    if (entry) this.changed([entry.ink]);
  }
  /** Computes some pieces again, such as when their font has arrived. */
  renew(wanted: (piece: Piece) => boolean) {
    const pieces = this.all().filter(wanted);
    pieces.forEach(forget);
    if (pieces.length) this.apply(pieces, []);
  }
  /** Ends the open step, which then can be undone. */
  settle() {
    const step: Change[] = [];
    for (const [id, before] of this.open) {
      const after = this.get(id);
      // Only set here, so no tool can forget it. Nobody else knows it yet.
      if (!before && after && after.type !== "link" && this.author)
        after.author ??= this.author;
      if (before !== after) step.push({ before, after });
    }
    this.open.clear();
    if (!step.length) return;
    this.past.push(step);
    if (this.past.length > 500) this.past.shift();
    this.future = [];
  }
  /** Takes the open step back. */
  cancel() {
    this.revert([...this.open].map(([id, before]) => [id, before]));
    this.open.clear();
  }
  commit(put: Piece[], drop: number[] = []) {
    this.settle();
    this.live(put, drop);
    this.settle();
  }
  undo() {
    this.settle();
    const step = this.past.pop();
    if (!step) return [];
    this.future.push(step);
    return this.revert(step.map((x) => [(x.before ?? x.after)!.id, x.before]));
  }
  redo() {
    this.settle();
    const step = this.future.pop();
    if (!step) return [];
    this.past.push(step);
    return this.revert(step.map((x) => [(x.before ?? x.after)!.id, x.after]));
  }
  private revert(to: [id: number, piece: Piece | undefined][]) {
    this.apply(
      to.flatMap(([, piece]) => piece ?? []),
      to.filter(([, piece]) => !piece).map(([id]) => id),
    );
    return to.filter(([, piece]) => piece).map(([id]) => id);
  }
  private apply(put: Piece[], drop: number[]) {
    const areas: Box[] = [];
    const follow = new Set<number>();
    for (const id of drop) this.take(id, areas, follow);
    // Links come last, because they need the places of the others.
    for (const late of [false, true])
      for (const piece of put)
        if ((piece.type === "link") === late) {
          this.take(piece.id, areas, follow);
          this.put(piece, areas);
          for (const id of this.linksOf(piece.id)) follow.add(id);
        }
    for (const { id } of put) follow.delete(id);
    for (const id of follow) {
      const piece = this.get(id);
      if (!piece) continue;
      this.take(id, areas);
      this.put(piece, areas);
    }
    this.sorted = undefined;
    this.changed(areas);
  }
  private take(id: number, areas: Box[], follow?: Set<number>) {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.grid.remove(id, entry.ink);
    this.entries.delete(id);
    areas.push(entry.ink);
    if (entry.piece.type === "link")
      for (const { piece } of [entry.piece.from, entry.piece.to])
        this.links.get(piece ?? 0)?.delete(id);
    else if (follow) for (const link of this.linksOf(id)) follow.add(link);
  }
  private put(piece: Piece, areas: Box[]) {
    const geometry = resolve(piece, this.get);
    const marks =
      piece.type === "link"
        ? []
        : marksOf(piece, geometry, this.reactions.get(piece.id));
    const ink = inkOf(piece, geometry, marks);
    this.entries.set(piece.id, { piece, geometry, marks, ink });
    this.grid.add(piece.id, ink);
    if (piece.type === "link")
      for (const { piece: held } of [piece.from, piece.to])
        if (held) {
          const known = this.links.get(held);
          if (known) known.add(piece.id);
          else this.links.set(held, new Set([piece.id]));
        }
    this.last = Math.max(this.last, piece.id, piece.group ?? 0);
    this.highest = Math.max(this.highest, piece.z);
    this.lowest = Math.min(this.lowest, piece.z);
    areas.push(ink);
  }
}
