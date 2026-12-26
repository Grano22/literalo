export type Point = { x: number; y: number };
export type Box = { x: number; y: number; width: number; height: number };

const round = (value: number) => Math.round(value * 10) / 10;
/** Paths only use the absolute commands M, L, Q, C and Z. */
export const pathPattern = /^M[MLQCZ\d .-]*$/;

/** Moves every coordinate of a path. */
export function mapPath(d: string, map: (point: Point) => Point) {
  return d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => {
    const point = map({ x: Number(x), y: Number(y) });
    return round(point.x) + " " + round(point.y);
  });
}
/** Turns a path into strokes of points. */
export function flatten(d: string): Point[][] {
  const strokes: Point[][] = [];
  let stroke: Point[] = [];
  for (const [, command, rest] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const values = rest.trim().split(/\s+/).filter(Boolean).map(Number);
    const points: Point[] = [];
    for (let i = 0; i + 1 < values.length; i += 2)
      points.push({ x: values[i], y: values[i + 1] });
    const from = stroke.at(-1);
    if (command === "M") strokes.push((stroke = [points[0]]));
    else if (command === "Z") stroke.push({ ...stroke[0] });
    else if (command === "L") stroke.push(...points);
    else if (from) {
      const curve = [from, ...points];
      for (let step = 1; step <= 12; step++) {
        const t = step / 12;
        let layer = curve;
        while (layer.length > 1)
          layer = layer.slice(1).map((point, i) => ({
            x: layer[i].x + (point.x - layer[i].x) * t,
            y: layer[i].y + (point.y - layer[i].y) * t,
          }));
        stroke.push(layer[0]);
      }
    }
  }
  return strokes;
}
export function boundsOf(points: Point[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return points.length
    ? { x: left, y: top, width: right - left, height: bottom - top }
    : { x: 0, y: 0, width: 0, height: 0 };
}
/** Drops points that lie closer together than anyone can see. */
export function thin(points: Point[], space = 2) {
  const kept = [points[0]];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (Math.hypot(point.x - last.x, point.y - last.y) >= space)
      kept.push(point);
  }
  const end = points[points.length - 1];
  if (kept[kept.length - 1] !== end) kept.push(end);
  return kept;
}
/** Draws a stroke through the middles of its points, so it looks smooth. */
export function smooth(points: Point[]) {
  const at = ({ x, y }: Point) => round(x) + " " + round(y);
  if (points.length < 3)
    return `M${at(points[0])} L${at(points.at(-1) ?? points[0])}`;
  let d = `M${at(points[0])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const next = points[i + 1];
    const middle = {
      x: (points[i].x + next.x) / 2,
      y: (points[i].y + next.y) / 2,
    };
    d += ` Q${at(points[i])} ${at(middle)}`;
  }
  return d + ` L${at(points.at(-1)!)}`;
}
/** Fits a figure from its box of 100 by 100 into another box. */
export const fit = (d: string, box: Box) =>
  mapPath(d, ({ x, y }) => ({
    x: box.x + (x / 100) * box.width,
    y: box.y + (y / 100) * box.height,
  }));

const own = new Map<string, Box>();
/** Stretches a path to a size, starting at zero. */
export function place(d: string, width: number, height: number) {
  let box = own.get(d);
  if (!box) {
    if (own.size > 2000) own.clear();
    own.set(d, (box = boundsOf(flatten(d).flat())));
  }
  const { x: left, y: top } = box;
  const flat = [box.width <= 1, box.height <= 1];
  const sx = flat[0] ? 1 : width / box.width;
  const sy = flat[1] ? 1 : height / box.height;
  return mapPath(d, ({ x, y }) => ({
    x: (x - left) * sx + (flat[0] ? width / 2 : 0),
    y: (y - top) * sy + (flat[1] ? height / 2 : 0),
  }));
}
export const toPath = (strokes: Point[][]) =>
  strokes.map((stroke) => smooth(stroke)).join(" ");
/** Turns a point around another one. The angle is in degrees. */
export function rotate(point: Point, around: Point, angle = 0): Point {
  if (!angle) return point;
  const [cos, sin] = [
    Math.cos((angle * Math.PI) / 180),
    Math.sin((angle * Math.PI) / 180),
  ];
  const [x, y] = [point.x - around.x, point.y - around.y];
  return { x: around.x + x * cos - y * sin, y: around.y + x * sin + y * cos };
}
export const grown = ({ x, y, width, height }: Box, by: number): Box => ({
  x: x - by,
  y: y - by,
  width: width + by * 2,
  height: height + by * 2,
});
export const overlap = (a: Box, b: Box) =>
  a.x <= b.x + b.width &&
  b.x <= a.x + a.width &&
  a.y <= b.y + b.height &&
  b.y <= a.y + a.height;
export const holds = (a: Box, b: Box) =>
  a.x <= b.x &&
  a.y <= b.y &&
  a.x + a.width >= b.x + b.width &&
  a.y + a.height >= b.y + b.height;
export const cornersOf = ({ x, y, width, height }: Box): Point[] => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
];
export const centerOf = ({ x, y, width, height }: Box): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});
