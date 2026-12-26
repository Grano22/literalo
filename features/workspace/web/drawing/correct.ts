import type { Figure } from "./figures";
import { ways } from "./links";
import { boundsOf, flatten, place, toPath, type Box, type Point } from "./path";
import { toWorld, type Of, type Piece } from "./pieces";
import { ends, turn, type Found } from "./recognize";

type Shape = Of<"shape">;
type Link = Of<"link">;
export type Drawn = Shape | Link;
export const pointsSomewhere = (figure: Figure) =>
  !!figure.turns || figure.id === "Shapes/Line";

/** The box of a drawing. Pieces are never thinner than one unit. */
const boxFor = (strokes: Point[][]): Box => {
  const box = boundsOf(strokes.flat());
  return {
    ...box,
    width: Math.max(box.width, 1),
    height: Math.max(box.height, 1),
  };
};
/** The strokes of the hand, where they belong now. */
export function strokesOf(piece: Piece, tips?: [Point, Point]): Point[][] {
  if (piece.type === "shape" && piece.ink)
    return flatten(place(piece.ink, piece.width, piece.height)).map((stroke) =>
      stroke.map((point) => toWorld(piece, point)),
    );
  if (piece.type !== "link" || !piece.ink || !tips) return [];
  const [from, to] = tips;
  const [x, y] = [(to.x - from.x) / 1000, (to.y - from.y) / 1000];
  return flatten(piece.ink).map((stroke) =>
    stroke.map((p) => ({
      x: from.x + p.x * x - p.y * y,
      y: from.y + p.x * y + p.y * x,
    })),
  );
}
const about = ({ id, z, group, locked, color, stroke, dash, text }: Drawn) => ({
  id,
  z,
  color,
  stroke,
  ...(group && { group }),
  ...(locked && { locked }),
  ...(dash && { dash }),
  ...(text && { text }),
});
/** Shows the drawing itself again. */
export function asDrawn(piece: Drawn, tips?: [Point, Point]): Drawn {
  if (piece.type === "shape") {
    const { figure: _, ...rest } = piece;
    return piece.ink ? rest : piece;
  }
  const strokes = strokesOf(piece, tips);
  if (!strokes.length) return piece;
  return {
    ...about(piece),
    type: "shape",
    ...boxFor(strokes),
    ink: toPath(strokes),
    size: 20,
  };
}
/**
 * Shows a piece as a figure and keeps the drawing. Arrows and lines become
 * links, so they can hold on to other pieces.
 */
export function asFigure(
  piece: Drawn,
  { figure, axis }: Pick<Found, "figure" | "axis">,
  tips?: [Point, Point],
): Drawn {
  if (!pointsSomewhere(figure)) {
    const shape = asDrawn(piece, tips);
    if (shape.type !== "shape") return piece;
    const fresh = !(piece.type === "shape" && piece.figure);
    return {
      ...shape,
      ...(fresh && figure.group === "Shapes" ? even(shape) : {}),
      figure: figure.id,
    };
  }
  const strokes = strokesOf(piece, tips);
  if (!strokes.length) return piece;
  const [from, to] = axis ?? direction(strokes);
  const far = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const laid = turn(strokes, from, to).map((stroke) =>
    stroke.map(({ x, y }) => ({ x: (x / far) * 1000, y: (y / far) * 1000 })),
  );
  return {
    ...about(piece),
    type: "link",
    from,
    to: straight(from, to),
    route: "straight",
    heads: [figure.name === "Two-way arrow", !!figure.turns],
    ink: toPath(laid),
  };
}
/** People start an arrow at its origin. */
function direction(strokes: Point[][]): [Point, Point] {
  const [a, b] = ends(strokes);
  const start = strokes[0][0];
  const far = (p: Point) => Math.hypot(p.x - start.x, p.y - start.y);
  return far(a) <= far(b) ? [a, b] : [b, a];
}
/** Nearly level and upright lines were meant to be so. */
function straight(from: Point, to: Point): Point {
  const [x, y] = [to.x - from.x, to.y - from.y];
  const far = Math.hypot(x, y);
  const way = ways.find((w) => w.x * x + w.y * y > far * 0.9975);
  return way ? { x: from.x + way.x * far, y: from.y + way.y * far } : to;
}
/** Almost equal sides were meant to be equal. */
function even({ x, y, width, height }: Box): Box {
  const ratio = width / height;
  if (ratio < 0.88 || ratio > 1.14) return { x, y, width, height };
  const side = (width + height) / 2;
  return {
    x: x + (width - side) / 2,
    y: y + (height - side) / 2,
    width: side,
    height: side,
  };
}
export const drawn = (
  strokes: Point[][],
  rest: Omit<Shape, "type" | "ink" | keyof Box>,
): Shape => {
  const ink = toPath(strokes);
  return { ...rest, type: "shape", ...boxFor(flatten(ink)), ink };
};

/** Splits strokes that were drawn apart, such as the letters of a word. */
export function cluster<T extends { points: Point[] }>(strokes: T[]): T[][] {
  const near = (a: Box, b: Box) => {
    const wide = Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width);
    const high = Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height);
    const size = Math.max(a.width, a.height, b.width, b.height);
    // Dots stand above or below their letter, but letters beside each other.
    return wide <= size * 0.04 && high <= size * 0.45;
  };
  let all = strokes.map((stroke) => ({
    box: boundsOf(stroke.points),
    strokes: [stroke],
  }));
  for (let i = 0; i < all.length; i++)
    for (let k = i + 1; k < all.length; k++)
      if (near(all[i].box, all[k].box)) {
        const strokes = [...all[i].strokes, ...all[k].strokes];
        const box = boundsOf(strokes.flatMap(({ points }) => points));
        all = [{ strokes, box }, ...all.filter((_, n) => n !== i && n !== k)];
        i = -1;
        break;
      }
  return all.map(({ strokes }) => strokes);
}
