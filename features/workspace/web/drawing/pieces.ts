import { z } from "zod";
import { mindFields } from "../../../../packages/shared/mind";
import { figureOf } from "./figures";
import { iconPattern } from "./icons";
import { connect } from "./links";
import {
  boundsOf,
  centerOf,
  cornersOf,
  flatten,
  grown,
  pathPattern,
  place,
  rotate,
  type Box,
  type Point,
} from "./path";
import { cardColors, cardKinds } from "./cards";
import { loadFont } from "./fonts";
import { isAddress } from "./address";
import { inkColor, readable } from "./colors";
import { forgetLayout, layoutOf, spotOf } from "./mind/layout";
import { largest, lineHeight, textWidth, wrap, type Align } from "./text";

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const spot = z.number().min(-1e6).max(1e6);
const length = z.number().min(1).max(1e6);
const words = z.string().max(5000);
const path = z.string().max(200_000).regex(pathPattern);
const size = z.number().min(2).max(2000);
const base = {
  id: z.number().int().min(1),
  /** The order. Higher ones cover lower ones. */
  z: z.number(),
  group: z.number().int().optional(),
  locked: z.literal(true).optional(),
};
const box = {
  ...base,
  x: spot,
  y: spot,
  width: length,
  height: length,
  angle: z.number().min(-360).max(360).optional(),
  /** The web page it leads to. */
  href: z.string().max(2000).refine(isAddress).optional(),
};
const line = {
  color,
  stroke: z.number().min(0.5).max(100),
  dash: z.enum(["dashed", "dotted"]).optional(),
};
/** Without a width there is no border. */
const border = {
  color: color.optional(),
  stroke: line.stroke.optional(),
  dash: line.dash,
};
/** How the text of a piece is set. Unknown fonts show as the usual one. */
const letters = {
  font: z.string().max(40).optional(),
  bold: z.literal(true).optional(),
  italic: z.literal(true).optional(),
  align: z.enum(["left", "center", "right"]).optional(),
};
/** Without a color of its own, text is dark or white by what it lies on. */
const letterColor = color.optional();
const tag = z.string().min(1).max(60);
const name = z.string().min(1).max(120);
const end = z.strictObject({
  x: spot,
  y: spot,
  /** The piece it is attached to. The point is used when that is gone. */
  piece: z.number().int().optional(),
  /** Top, right, bottom or left. Without it the best place is used. */
  side: z.number().int().min(0).max(3).optional(),
});
const piece = z.discriminatedUnion("type", [
  z.strictObject({
    ...box,
    ...line,
    type: z.literal("shape"),
    /** The figure it is shown as. Without it the drawing itself is shown. */
    figure: z.string().max(100).optional(),
    /** What the hand drew. It stays, so a correction can always change. */
    ink: path.optional(),
    fill: color.optional(),
    /** Drawn with the highlighter. */
    soft: z.literal(true).optional(),
    text: words.optional(),
    size,
    ...letters,
    letterColor,
  }),
  z.strictObject({
    ...box,
    ...border,
    type: z.literal("note"),
    fill: color,
    text: words.optional(),
    /** Without it the text gets as large as the note allows. */
    size: size.optional(),
    ...letters,
    letterColor,
  }),
  z.strictObject({
    ...box,
    type: z.literal("pad"),
    fill: color,
    /** The text of the top note, and those of the next ones. */
    text: words.optional(),
    notes: z.array(words).max(500),
    /** Gives empty notes when there are no more texts. */
    endless: z.literal(true).optional(),
    size: size.optional(),
    ...letters,
    letterColor,
  }),
  z.strictObject({
    ...box,
    type: z.literal("text"),
    text: words,
    size,
    ...letters,
    color,
    /** The width was chosen, so the text wraps. */
    fixed: z.literal(true).optional(),
  }),
  z.strictObject({
    ...box,
    type: z.literal("icon"),
    icon: z.string().regex(iconPattern),
    /** Only icons of one color take it. */
    color: color.optional(),
    /** A colored square behind the icon, which is white then. */
    tile: color.optional(),
    /** The label below. */
    text: words.optional(),
    size: size.optional(),
    ...letters,
    letterColor,
  }),
  z.strictObject({
    ...box,
    type: z.literal("image"),
    /** The asset that holds the picture. */
    asset: z.uuid(),
    /** The caption below. */
    text: words.optional(),
    size: size.optional(),
    ...letters,
    letterColor,
  }),
  z.strictObject({
    ...box,
    type: z.literal("ui"),
    /** A component of the library. */
    component: z.string().max(40),
    /** One line for each part. */
    text: words.optional(),
    color: color.optional(),
    dark: z.literal(true).optional(),
  }),
  z.strictObject({
    ...box,
    ...border,
    type: z.literal("card"),
    kind: z.enum(cardKinds),
    fill: color,
    /** The title. */
    text: words.optional(),
    body: words.optional(),
    status: z.string().max(100).optional(),
    labels: z
      .array(z.strictObject({ text: tag, color: z.enum(cardColors) }))
      .max(20)
      .optional(),
    tags: z.array(tag).max(30).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    assignee: name.optional(),
    owner: name.optional(),
    /** The ticket or feature it stands for. */
    record: z.uuid().optional(),
  }),
  z.strictObject({
    ...box,
    ...mindFields(z.string().max(2000).refine(isAddress)),
    type: z.literal("mind"),
    text: z.undefined().optional(),
  }),
  z.strictObject({
    ...box,
    type: z.literal("frame"),
    text: words.optional(),
  }),
  z.strictObject({
    ...base,
    ...line,
    type: z.literal("link"),
    from: end,
    to: end,
    route: z.enum(["straight", "curved", "elbow"]),
    heads: z.tuple([z.boolean(), z.boolean()]),
    text: words.optional(),
    /** The drawing, laid along a line from zero to 1000. */
    ink: path.optional(),
  }),
]);
export { inkColor, readable };
export const board = z.array(piece).max(20_000);
export type Piece = z.infer<typeof piece>;
export type Of<T extends Piece["type"]> = Extract<Piece, { type: T }>;
export type Boxed = Exclude<Piece, { type: "link" }>;
export type End = Of<"link">["from"];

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
/** Pictures have their text below and keep their proportions. */
export const isPicture = (piece: Piece): piece is Of<"icon"> | Of<"image"> =>
  piece.type === "icon" || piece.type === "image";
/** How wide the text of a piece may get before it breaks. */
export function spaceOf(piece: Boxed) {
  if (piece.type === "note" || piece.type === "pad") return piece.width * 0.86;
  if (piece.type === "icon") return Math.max(110, piece.width * 1.7);
  if (piece.type === "image") return Math.max(110, piece.width);
  if (piece.type !== "shape") return piece.width;
  const part = room[figureOf(piece.figure)?.name ?? ""] ?? 0.88;
  return Math.max(piece.width * part, 20);
}
/** The part of a stack that is glued. Here it is moved, not torn. */
export const strip = 0.14;
/** Others lay out their text by themselves. */
export type Lettered = Exclude<
  Boxed,
  { type: "frame" | "ui" | "card" | "mind" }
>;
/** Where the lines of a text start, end or have their middle. */
export function lettersAt(piece: Lettered, geometry: Geometry) {
  const text = piece.type === "text";
  const { width, height } = piece;
  const align: Align = piece.align ?? (text ? "left" : "center");
  const edge = text ? 0 : (width - spaceOf(piece)) / 2;
  const x = { left: edge, center: width / 2, right: width - edge }[align];
  let middle = height / 2;
  if (piece.type === "pad") middle += (height * strip) / 2;
  if (isPicture(piece)) middle = height + 6 + highOf(geometry) / 2;
  const color =
    piece.type === "text"
      ? piece.color
      : (piece.letterColor ??
        readable(geometry.closed && "fill" in piece ? piece.fill : undefined));
  return { align, x, middle, color };
}
/** The height of the text, or of one line while there is none. */
const highOf = ({ text, size }: Geometry) =>
  Math.max(1, text.length) * size * lineHeight;
function build(piece: Boxed): Geometry {
  // Measured again once the font is there.
  if (piece.type === "mind") {
    if (piece.font)
      for (const bold of [false, true]) void loadFont(piece.font, bold);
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
    const high = height * (piece.type === "note" ? 0.86 : 1 - strip * 2.4);
    size = piece.size ?? largest(words, spaceOf(piece), high, piece);
    if (words) text = wrap(words, spaceOf(piece), size, piece);
  } else if (isPicture(piece)) {
    size = piece.size ?? 15;
    if (words) text = wrap(words, spaceOf(piece), size, piece);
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
/** Everything that gets painted, with line widths, heads and text. */
export function inkOf(piece: Piece, geometry: Geometry): Box {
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
  if (isPicture(piece) && high) {
    // The label is often wider than the picture and lies below it.
    const wide = Math.max(
      piece.width,
      ...geometry.text.map((x) => textWidth(x, geometry.size, piece)),
    );
    const { x, y, width, height } = piece;
    const whole = {
      x: x - (spaceOf(piece) - width) / 2 - 2,
      y,
      width: Math.max(wide, spaceOf(piece)) + 4,
      height: height + high + 10,
    };
    const center = centerOf(piece);
    return grown(
      boundsOf(cornersOf(whole).map((x) => rotate(x, center, piece.angle))),
      2,
    );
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
  if (!inside) return 0;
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
