import { z } from "zod";
import type { Figure } from "./figures";
import {
  boundsOf,
  flatten,
  mapPath,
  pathPattern,
  type Box,
  type Point,
} from "./path";
import type { Found } from "./recognize";

export const paper = { width: 1200, height: 800 };
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const place = z.number().min(-100000).max(100000);
const shape = z.union([
  z.strictObject({
    id: z.number().int(),
    d: z.string().max(200000).regex(pathPattern),
    color,
    width: z.number().min(0.5).max(100),
    /** How solid the inside of a closed figure is, from 0 to 1. */
    fill: z.number().min(0).max(1),
    /** The figure it was corrected to or inserted as. */
    figure: z.string().max(100).optional(),
  }),
  z.strictObject({
    id: z.number().int(),
    text: z.string().min(1).max(500),
    x: place,
    y: place,
    size: z.number().min(4).max(1000),
    color,
  }),
]);
export type Shape = z.infer<typeof shape>;
export const drawing = z.array(shape).max(5000);

const lines = new WeakMap<Shape, Point[][]>();
/** Shapes never change, so what is computed from one stays right. */
function linesOf(shape: Extract<Shape, { d: string }>) {
  let known = lines.get(shape);
  if (!known) lines.set(shape, (known = flatten(shape.d)));
  return known;
}
const ruler =
  typeof OffscreenCanvas === "undefined"
    ? null
    : new OffscreenCanvas(1, 1).getContext("2d");
function textWidth(text: string, size: number) {
  if (!ruler) return text.length * size * 0.6;
  ruler.font = "100px system-ui, sans-serif";
  return (ruler.measureText(text).width * size) / 100;
}
const boxes = new WeakMap<Shape, Box>();
export function boxOf(shape: Shape): Box {
  let box = boxes.get(shape);
  if (!box) {
    if ("d" in shape) box = boundsOf(linesOf(shape).flat());
    else {
      const { x, y, size, text } = shape;
      const width = textWidth(text, size);
      box = { x, y: y - size, width, height: size * 1.3 };
    }
    boxes.set(shape, box);
  }
  return box;
}
/** The box with the width of the line, which is what gets painted. */
export function inkOf(shape: Shape): Box {
  const { x, y, width, height } = boxOf(shape);
  const edge = "width" in shape ? shape.width / 2 + 1 : shape.size * 0.3;
  return {
    x: x - edge,
    y: y - edge,
    width: width + edge * 2,
    height: height + edge * 2,
  };
}
/** Whether a point lies on the line of a shape, or in its filled inside. */
export function touches(shape: Shape, { x, y }: Point, slack: number) {
  if ("text" in shape) {
    const box = boxOf(shape);
    return (
      x >= box.x - slack &&
      x <= box.x + box.width + slack &&
      y >= box.y - slack &&
      y <= box.y + box.height + slack
    );
  }
  const reach = (shape.width / 2 + slack) ** 2;
  let within = false;
  for (const line of linesOf(shape)) {
    for (let i = 0; i < line.length; i++) {
      const [a, b] = [line[i ? i - 1 : 0], line[i]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const length = dx * dx + dy * dy;
      const t = length
        ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length))
        : 0;
      if ((x - a.x - dx * t) ** 2 + (y - a.y - dy * t) ** 2 <= reach)
        return true;
      if (a.y > y !== b.y > y && x < a.x + (dx * (y - a.y)) / dy)
        within = !within;
    }
  }
  return within && inside(shape) > 0;
}
export function resize(shape: Shape, from: Box, to: Box): Shape {
  const sx = from.width > 1 ? to.width / from.width : 1;
  const sy = from.height > 1 ? to.height / from.height : 1;
  if ("text" in shape) {
    const size = Math.min(1000, Math.max(4, shape.size * sy));
    return { ...shape, size, x: to.x, y: to.y + size };
  }
  return {
    ...shape,
    d: mapPath(shape.d, ({ x, y }) => ({
      x: to.x + (x - from.x) * sx,
      y: to.y + (y - from.y) * sy,
    })),
  };
}
export const moved = (box: Box, x: number, y: number): Box => ({
  ...box,
  x: box.x + x,
  y: box.y + y,
});

/** Draws the clean figure exactly where the free drawing was. */
export function corrected({ figure, axis }: Found, strokes: Point[][]) {
  if (axis) {
    let [from, to] = axis;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const straight = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(angle - straight) < 0.07) {
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      to = {
        x: from.x + Math.cos(straight) * length,
        y: from.y + Math.sin(straight) * length,
      };
    }
    return arrow(from, to, figure.name === "Arrow" ? 1 : figure.turns ? 2 : 0);
  }
  const box = boundsOf(strokes.flat());
  const ratio = box.width / (box.height || 1);
  // Almost equal sides were meant to be equal.
  if (figure.group === "Shapes" && ratio > 0.88 && ratio < 1.14) {
    const side = (box.width + box.height) / 2;
    box.x += (box.width - side) / 2;
    box.y += (box.height - side) / 2;
    box.width = box.height = side;
  }
  return stretch(figure.d, box);
}
function arrow(from: Point, to: Point, heads: number) {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const size = Math.min(40, Math.max(10, length * 0.24));
  const [x, y] = [(to.x - from.x) / length, (to.y - from.y) / length];
  const at = (point: Point) => `${point.x} ${point.y}`;
  const head = (tip: Point, way: number) =>
    " M" +
    [
      {
        x: tip.x - (x * way + y * 0.6) * size,
        y: tip.y - (y * way - x * 0.6) * size,
      },
      tip,
      {
        x: tip.x - (x * way - y * 0.6) * size,
        y: tip.y - (y * way + x * 0.6) * size,
      },
    ]
      .map(at)
      .join(" L");
  let d = `M${at(from)} L${at(to)}`;
  if (heads > 0) d += head(to, 1);
  if (heads > 1) d += head(from, -1);
  return mapPath(
    d.replace(/-?\d+\.\d+(e-?\d+)?/g, (n) => Number(n).toFixed(2)),
    (p) => p,
  );
}
function stretch(d: string, box: Box) {
  const own = boundsOf(flatten(d).flat());
  const sy = own.height > 1 ? box.height / own.height : 1;
  const sx = own.width > 1 ? box.width / own.width : sy;
  const left = own.width > 1 ? box.x : box.x + box.width / 2;
  return mapPath(d, ({ x, y }) => ({
    x: left + (x - own.x) * sx,
    y: box.y + (y - own.y) * sy,
  }));
}
export function inserted({ d, name, turns, aspect }: Figure) {
  const [x, y] = [paper.width / 2, paper.height / 2];
  if (turns || name === "Line")
    return arrow(
      { x: x - 120, y },
      { x: x + 120, y },
      name === "Arrow" ? 1 : turns ? 2 : 0,
    );
  const width = 180 * aspect;
  return stretch(d, { x: x - width / 2, y: y - 90, width, height: 180 });
}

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

const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
const unescape = (text: string) =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
/** Writes a plain SVG that also keeps the shapes for later changes. */
export function toSvg(shapes: Shape[], title: string) {
  const { x, y, width, height } = boundsOf(
    shapes.flatMap((shape) => {
      const { x, y, width, height } = inkOf(shape);
      return [
        { x: x - 8, y: y - 8 },
        { x: x + width + 8, y: y + height + 8 },
      ];
    }),
  );
  const view = [x, y, width, height].map((n) => Math.round(n)).join(" ");
  const body = shapes.map((shape) =>
    "d" in shape
      ? `<path d="${shape.d}" stroke="${shape.color}" stroke-width="${shape.width}" fill="${inside(shape) ? shape.color : "none"}" fill-opacity="${inside(shape)}"/>`
      : `<text x="${shape.x}" y="${shape.y}" font-size="${shape.size}" fill="${shape.color}">${escape(shape.text)}</text>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" stroke-linecap="round" stroke-linejoin="round" font-family="system-ui, sans-serif"><title>${escape(title)}</title><metadata id="literalo-drawing">${escape(JSON.stringify(shapes))}</metadata>${body.join("")}</svg>`;
}
export const inside = (shape: Shape) =>
  "d" in shape && shape.d.includes("Z") ? shape.fill : 0;
/** Returns nothing for files that the designer did not write. */
export function fromSvg(svg: string): Shape[] | undefined {
  const [, kept] =
    /<metadata id="literalo-drawing">([^<]*)<\/metadata>/.exec(svg) ?? [];
  if (!kept) return;
  try {
    return drawing.parse(JSON.parse(unescape(kept)));
  } catch {
    return;
  }
}
