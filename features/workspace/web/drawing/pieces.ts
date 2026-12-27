import {
  board,
  type Boxed,
  type End,
  type Of,
  type Piece,
} from "../../../../packages/shared/board";
import { figureOf } from "./figures";
import { connect } from "./links";
import {
  boundsOf,
  centerOf,
  cornersOf,
  flatten,
  grown,
  holds,
  place,
  rotate,
  type Box,
  type Point,
} from "./path";
import { captionOf, captionSpace, type Picture } from "./caption";
import { loadFont } from "./fonts";
import { inkColor, readable } from "./colors";
import { footOf, type Mark } from "./marks";
import { forgetLayout, layoutOf, spotOf } from "./mind/layout";
import { fontsOf, forgetTable } from "./table/layout";
import { largest, lineHeight, textWidth, wrap, type Align } from "./text";

export { inkColor, readable };
export { board };
export type { Boxed, End, Of, Piece };

/** What is computed from a piece. Boxed pieces start at zero, unrotated. */
export type Geometry = {
  d: string;
  lines: Point[][];
  closed: boolean;
  /** The lines of the text and their size. */
  text: string[];
  size: number;
  /** Only links: filled arrow heads, both ends and the place of the text. */
  heads?: string;
  ends?: [Point, Point];
  middle?: Point;
  /** Kept by the renderer. */
  path?: Path2D;
  tips?: Path2D;
};
/** The part of the width that text may use inside a figure. */
const room: Record<string, number> = {
  Ellipse: 0.72,
  Diamond: 0.55,
  Triangle: 0.5,
  Hexagon: 0.72,
  Star: 0.45,
  Heart: 0.6,
  Cloud: 0.66,
};
/** Pictures have their text beside them and keep their proportions. */
export const isPicture = (piece: Piece): piece is Picture =>
  piece.type === "icon" || piece.type === "image" || piece.type === "pdf";
/** These stay level, so their words can always be read. */
export const isLevel = (piece: Piece): piece is Of<"mind"> | Of<"table"> =>
  piece.type === "mind" || piece.type === "table";
/** How wide the text of a piece may get before it breaks. */
export function spaceOf(piece: Boxed) {
  if (piece.type === "note" || piece.type === "pad")
    return piece.width * partOf(piece);
  if (isPicture(piece)) return captionSpace(piece);
  if (piece.type !== "shape") return piece.width;
  return Math.max(piece.width * partOf(piece), 20);
}
function partOf(piece: Boxed) {
  if (piece.type !== "shape") return 0.86;
  return room[figureOf(piece.figure)?.name ?? ""] ?? 0.88;
}
/** The part of a stack that is glued. Here it is moved, not torn. */
export const strip = 0.14;
/** Others lay out their text by themselves. */
export type Lettered = Exclude<
  Boxed,
  { type: "frame" | "ui" | "card" | "mind" | "table" }
>;
/** Where the lines of a text start, end or have their middle. */
export function lettersAt(piece: Lettered, geometry: Geometry) {
  const text = piece.type === "text";
  const { width } = piece;
  // Labels take the lower part of a note.
  const height = piece.height - footOf(piece);
  const align: Align = piece.align ?? (text ? "left" : "center");
  const edge = text ? 0 : (width - spaceOf(piece)) / 2;
  const x = { left: edge, center: width / 2, right: width - edge }[align];
  const high = highOf(geometry);
  const top = piece.type === "pad" ? height * strip : 0;
  // As far from the edge as at the sides. Text without that room stays central.
  // The wider text may get in a diamond, the less high.
  const part = partOf(piece);
  const inset = (height - top) * (part < 0.6 ? part : 1 - part) * 0.5;
  const free = Math.max(0, (height - top - high) / 2 - inset);
  const way = "vertical" in piece ? piece.vertical : undefined;
  const center = (height + top) / 2;
  let middle = center + (way === "top" ? -free : way === "bottom" ? free : 0);
  if (isPicture(piece)) {
    const { y, height } = captionOf(
      piece,
      geometry,
      Math.max(1, geometry.text.length),
    )!;
    middle = y + height / 2;
  }
  const behind = isPicture(piece)
    ? geometry.text.length
      ? piece.ribbon
      : undefined
    : geometry.closed && "fill" in piece
      ? piece.fill
      : undefined;
  const color =
    piece.type === "text"
      ? piece.color
      : (piece.letterColor ?? readable(behind));
  return { align, x, middle, color };
}
/** The height of the text, or of one line while there is none. */
const highOf = ({ text, size }: Geometry) =>
  Math.max(1, text.length) * size * lineHeight;
function build(piece: Boxed): Geometry {
  // Measured again once the font is there.
  if (piece.type === "mind" || piece.type === "table") {
    const fonts = piece.type === "table" ? fontsOf(piece) : [piece.font];
    for (const font of fonts)
      for (const bold of [false, true]) void loadFont(font, bold);
  } else if ("font" in piece && piece.font)
    void loadFont(piece.font, piece.bold);
  const { width, height } = piece;
  let d = `M0 0 L${width} 0 L${width} ${height} L0 ${height} Z`;
  let [text, size]: [string[], number] = [[], 16];
  const words = piece.text ?? "";
  if (piece.type === "shape") {
    const figure = figureOf(piece.figure);
    if (figure)
      d = figure.build?.(width, height) ?? place(figure.d, width, height);
    else if (piece.ink) d = place(piece.ink, width, height);
    size = piece.size;
    if (words) text = wrap(words, spaceOf(piece), size, piece);
  } else if (piece.type === "note" || piece.type === "pad") {
    const room = height - footOf(piece);
    const high = room * (piece.type === "note" ? 0.86 : 1 - strip * 2.4);
    size = piece.size ?? largest(words, spaceOf(piece), high, piece);
    if (words) text = wrap(words, spaceOf(piece), size, piece);
  } else if (isPicture(piece)) {
    size = piece.size ?? 15;
    if (words && !piece.bare) text = wrap(words, spaceOf(piece), size, piece);
  } else if (piece.type === "text") {
    size = piece.size;
    text = piece.fixed ? wrap(words, width, size, piece) : words.split("\n");
  } else if (words && piece.type === "frame")
    text = [words.replaceAll("\n", " ")];
  return { d, lines: flatten(d), closed: d.includes("Z"), text, size };
}
const known = new WeakMap<Piece, Geometry>();
/** Pieces never change, so what was computed from one stays right. */
export function geometryOf(piece: Boxed) {
  let geometry = known.get(piece);
  if (!geometry) known.set(piece, (geometry = build(piece)));
  return geometry;
}
export function forget(piece: Piece) {
  known.delete(piece);
  if (piece.type === "mind") forgetLayout(piece);
  if (piece.type === "table") forgetTable(piece);
}
/** Moving or turning a piece keeps its geometry, however long its path is. */
export function shifted<T extends Boxed>(piece: T, x: number, y: number): T {
  const next = { ...piece, x: piece.x + x, y: piece.y + y };
  known.set(next, geometryOf(piece));
  return next;
}
export const toWorld = (piece: Boxed, { x, y }: Point) =>
  rotate({ x: x + piece.x, y: y + piece.y }, centerOf(piece), piece.angle);
export function toLocal(piece: Boxed, point: Point) {
  const { x, y } = rotate(point, centerOf(piece), -(piece.angle ?? 0));
  return { x: x - piece.x, y: y - piece.y };
}
/** The straight box around a piece. */
export function outerOf(piece: Boxed): Box {
  if (!piece.angle) {
    const { x, y, width, height } = piece;
    return { x, y, width, height };
  }
  const center = centerOf(piece);
  return boundsOf(
    cornersOf(piece).map((corner) => rotate(corner, center, piece.angle)),
  );
}
/** Gives a text the box that its words need. */
export function fitted(piece: Of<"text">): Of<"text"> {
  const lines = piece.fixed
    ? wrap(piece.text, piece.width, piece.size, piece)
    : piece.text.split("\n");
  const width = piece.fixed
    ? piece.width
    : Math.max(
        piece.size / 2,
        ...lines.map((x) => textWidth(x, piece.size, piece)),
      );
  return { ...piece, width, height: lines.length * piece.size * lineHeight };
}
/** The straight box around marks, which turn with their piece. */
export const markBox = (piece: Boxed, marks: Mark[]) =>
  boundsOf(marks.flatMap(cornersOf).map((point) => toWorld(piece, point)));
/** Everything that gets painted, also what is below the piece. */
export function inkOf(
  piece: Piece,
  geometry: Geometry,
  marks: Mark[] = [],
): Box {
  const ink = ownInk(piece, geometry);
  if (!marks.length || piece.type === "link") return ink;
  const below = grown(markBox(piece, marks), 2);
  return boundsOf([...cornersOf(ink), ...cornersOf(below)]);
}
/** What gets painted of the piece itself: lines, heads and text. */
function ownInk(piece: Piece, geometry: Geometry): Box {
  const high = geometry.text.length * geometry.size * lineHeight;
  if (piece.type === "link") {
    const { x, y, width, height } = boundsOf(geometry.lines.flat());
    const points = cornersOf({ x, y, width, height });
    if (high && geometry.middle) {
      const wide = Math.max(
        ...geometry.text.map((x) => textWidth(x, geometry.size)),
      );
      const { x, y } = geometry.middle;
      const label = { x: x - wide / 2, y: y - high / 2, width: wide };
      points.push(...cornersOf(grown({ ...label, height: high }, 6)));
    }
    return grown(boundsOf(points), 10 + piece.stroke * 3);
  }
  if (piece.type === "frame") {
    const box = grown(outerOf(piece), 2);
    return { ...box, y: box.y - 30, height: box.height + 30 };
  }
  const caption = isPicture(piece) && captionOf(piece, geometry);
  if (caption) {
    // It is often wider than the picture. Letters can start at its sides.
    const wide = Math.max(caption.width, spaceOf(piece));
    const x = (piece.width - wide) / 2;
    const corners = cornersOf({ ...caption, x, width: wide });
    const all = [
      ...corners.map((p) => toWorld(piece, p)),
      ...cornersOf(outerOf(piece)),
    ];
    return grown(boundsOf(all), 4);
  }
  const over = Math.max(0, (high - piece.height) / 2);
  // The sign of its link stands beside a text.
  const beside = piece.type === "text" && piece.href ? 26 : 0;
  const edge =
    piece.type === "shape"
      ? piece.stroke / 2 + 1
      : piece.type === "pad"
        ? 20
        : 6 + (("stroke" in piece && piece.stroke) || 0) / 2;
  return grown(outerOf(piece), Math.max(beside, edge + over));
}
/** The distance to the nearest line, squared, and whether it is inside. */
function reach(lines: Point[][], { x, y }: Point) {
  let least = Infinity;
  // Counts turns like painting does, so what is filled is also inside.
  let turns = 0;
  for (const stroke of lines)
    for (let i = 0; i < stroke.length; i++) {
      const [a, b] = [stroke[i ? i - 1 : 0], stroke[i]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const size = dx * dx + dy * dy;
      const t = size
        ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / size))
        : 0;
      least = Math.min(
        least,
        (x - a.x - dx * t) ** 2 + (y - a.y - dy * t) ** 2,
      );
      if (a.y > y !== b.y > y && x < a.x + (dx * (y - a.y)) / dy)
        turns += dy > 0 ? 1 : -1;
    }
  return { least, within: turns !== 0 };
}
/**
 * How clearly a point means a piece: 2 when it is on something visible, 1 in
 * the empty inside, where something else may be meant.
 */
export function touches(
  piece: Piece,
  geometry: Geometry,
  point: Point,
  slack: number,
): 0 | 1 | 2 {
  if (piece.type === "link") {
    if (geometry.middle && geometry.text.length) {
      const { x, y } = geometry.middle;
      const high = (geometry.text.length * geometry.size * lineHeight) / 2;
      const wide = textWidth(geometry.text[0], geometry.size) / 2;
      if (Math.abs(point.x - x) < wide && Math.abs(point.y - y) < high)
        return 2;
    }
    const { least } = reach(geometry.lines, point);
    return least <= (piece.stroke / 2 + slack) ** 2 ? 2 : 0;
  }
  const { x, y } = toLocal(piece, point);
  const { width, height } = piece;
  const inside =
    x >= -slack && y >= -slack && x <= width + slack && y <= height + slack;
  if (piece.type === "frame") {
    if (y < 0 && y > -30 && x >= 0 && x <= width) return 2;
    if (!inside) return 0;
    const edge = Math.min(x, y, width - x, height - y);
    return edge <= slack ? 2 : 0;
  }
  if (!inside) {
    const caption = isPicture(piece) && captionOf(piece, geometry);
    return caption &&
      holds(grown(caption, slack), { x, y, width: 0, height: 0 })
      ? 2
      : 0;
  }
  if (piece.type === "mind") {
    // Between its topics a map lets others through.
    const { scale = 1 } = piece;
    const at = { x: x / scale, y: y / scale };
    return spotOf(layoutOf(piece), at, slack / scale) ? 2 : 1;
  }
  if (piece.type !== "shape") return 2;
  const { least, within } = reach(geometry.lines, { x, y });
  if (least <= (piece.stroke / 2 + slack) ** 2) return 2;
  if (within && geometry.closed) return piece.fill ? 2 : 1;
  return piece.figure ? 0 : 1;
}
/** Whether a selection frame meets a piece, and not only its box. */
export function meets(piece: Piece, geometry: Geometry, box: Box) {
  if (piece.type !== "link" && piece.type !== "shape") return true;
  const at = (point: Point) =>
    piece.type === "link" ? point : toWorld(piece, point);
  return geometry.lines.some((stroke) =>
    stroke.some((point, i) =>
      crosses(at(stroke[i ? i - 1 : 0]), at(point), box),
    ),
  );
}
function crosses(a: Point, b: Point, box: Box) {
  let [from, to] = [0, 1];
  for (const [start, way, low, high] of [
    [a.x, b.x - a.x, box.x, box.x + box.width],
    [a.y, b.y - a.y, box.y, box.y + box.height],
  ]) {
    if (!way) {
      if (start < low || start > high) return false;
      continue;
    }
    const [t, u] = [(low - start) / way, (high - start) / way];
    from = Math.max(from, Math.min(t, u));
    to = Math.min(to, Math.max(t, u));
  }
  return from <= to;
}
/** Where the sign of a link is, and how large it is. */
export const signSize = 10;
export const signAt = ({ type, width, height }: Boxed): Point =>
  type === "text" ? { x: width + 14, y: height / 2 } : { x: width - 14, y: 14 };
export const resolve = (
  piece: Piece,
  find: (id?: number) => Piece | undefined,
) => (piece.type === "link" ? connect(piece, find) : geometryOf(piece));
