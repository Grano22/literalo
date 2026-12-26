import { figures, type Figure } from "./figures";
import { boundsOf, fit, flatten, type Point } from "./path";

/**
 * Finds the figure a drawing resembles, in the browser and without a service.
 * It compares clouds of points, so the order and direction of strokes do not
 * matter. The method follows the published $P recognizer.
 */
const size = 40;
/** `length` is that of all strokes after scaling. Scribbles have a long one. */
type Cloud = { points: Point[]; aspect: number; length: number };
export type Match = { figure: Figure; distance: number };
/** Above this mean distance a drawing stays as it is. */
export const limit = 0.1;

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const lengthOf = (stroke: Point[]) =>
  stroke.reduce((sum, p, i) => sum + (i ? gap(stroke[i - 1], p) : 0), 0);

/** Places the same number of points evenly along all strokes. */
function resample(strokes: Point[][]) {
  const step = strokes.reduce((sum, s) => sum + lengthOf(s), 0) / (size - 1);
  const points: Point[] = [];
  let carried = step;
  for (const stroke of strokes) {
    for (let i = 1; i < stroke.length; i++) {
      const [a, b] = [stroke[i - 1], stroke[i]];
      const length = gap(a, b);
      let at = step - carried;
      while (at <= length && length) {
        const t = at / length;
        points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        at += step;
      }
      carried = length - (at - step);
      if (carried > step) carried = step;
    }
  }
  const last = strokes.at(-1)?.at(-1);
  while (points.length < size && last) points.push(last);
  return points.slice(0, size);
}
/** Stretches a drawing to a square, unless it is nearly a line. */
function cloud(strokes: Point[][], keep = false): Cloud {
  const box = boundsOf(strokes.flat());
  const most = Math.max(box.width, box.height) || 1;
  const thin = keep || Math.min(box.width, box.height) < most * 0.2;
  const [w, h] = thin ? [most, most] : [box.width, box.height];
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const scaled = strokes.map((stroke) =>
    stroke.map(({ x, y }) => ({
      x: (x - center.x) / w,
      y: (y - center.y) / h,
    })),
  );
  return {
    points: resample(scaled),
    length: scaled.reduce((sum, stroke) => sum + lengthOf(stroke), 0),
    aspect:
      Math.max(box.width, most * 0.05) / Math.max(box.height, most * 0.05),
  };
}
/** The mean distance after giving each point its nearest free partner. */
function compare(a: Point[], b: Point[], start: number, best: number) {
  const free = b.map((_, i) => i);
  const total = (size + 1) / 2;
  let sum = 0;
  for (let n = 0; n < size; n++) {
    const from = a[(start + n) % size];
    let nearest = 0;
    let least = Infinity;
    for (let i = 0; i < free.length; i++) {
      const to = b[free[i]];
      const distance = (from.x - to.x) ** 2 + (from.y - to.y) ** 2;
      if (distance < least) [least, nearest] = [distance, i];
    }
    free.splice(nearest, 1);
    sum += Math.sqrt(least) * (1 - n / size);
    if (sum / total >= best) return best;
  }
  return sum / total;
}
function distance({ points: a, length }: Cloud, other: Cloud) {
  const b = other.points;
  let best = Infinity;
  for (let start = 0; start < size; start += 5)
    best = Math.min(compare(a, b, start, best), compare(b, a, start, best));
  return best + Math.abs(Math.log(length / other.length)) * 0.08;
}
const templates = new Map<string, Cloud[]>();
function templatesOf(figure: Figure) {
  let known = templates.get(figure.id);
  if (!known) {
    const box = { x: 0, y: 0, width: 100 * figure.aspect, height: 100 };
    known = [figure.d, ...figure.also].map((d) =>
      cloud(flatten(fit(d, box)), figure.turns),
    );
    templates.set(figure.id, known);
  }
  return known;
}
/** The two points that lie farthest apart. They are the ends of an arrow. */
export function ends(strokes: Point[][]): [Point, Point] {
  const points = resample(strokes);
  let found: [Point, Point] = [points[0], points[0]];
  for (const a of points)
    for (const b of points) if (gap(a, b) > gap(...found)) found = [a, b];
  return found;
}
export function turn(strokes: Point[][], from: Point, to: Point) {
  const length = gap(from, to) || 1;
  const [cos, sin] = [(to.x - from.x) / length, (to.y - from.y) / length];
  return strokes.map((stroke) =>
    stroke.map(({ x, y }) => ({
      x: (x - from.x) * cos + (y - from.y) * sin,
      y: (y - from.y) * cos - (x - from.x) * sin,
    })),
  );
}
/** How far a stroke leaves the straight way between its ends. */
function bend(strokes: Point[][]) {
  if (strokes.length !== 1) return Infinity;
  const [stroke] = strokes;
  const [a, b] = [stroke[0], stroke.at(-1)!];
  const length = gap(a, b);
  if (length < lengthOf(stroke) * 0.9) return Infinity;
  return Math.max(
    ...turn(strokes, a, b)[0].map(({ y }) => Math.abs(y) / length),
  );
}
/** An arrow has a shaft: between its ends nothing leaves the straight way. */
function shaft(strokes: Point[][], from: Point, to: Point) {
  const length = gap(from, to) || 1;
  return resample(turn(strokes, from, to)).every(
    ({ x, y }) =>
      x < length * 0.35 || x > length * 0.65 || Math.abs(y) < length * 0.1,
  );
}
export type Found = Match & {
  /** Where an arrow or line begins and ends. */
  axis?: [Point, Point];
};
/** The most similar enabled figures, the best one first. */
export function recognize(
  strokes: Point[][],
  enabled: ReadonlySet<string>,
): Found[] {
  const found: Found[] = [];
  const drawn = cloud(strokes);
  const axis = ends(strokes);
  const ways = [axis, [axis[1], axis[0]] as [Point, Point]].map((way) => ({
    way,
    cloud: cloud(turn(strokes, ...way), true),
  }));
  const pointed = shaft(strokes, ...axis);
  for (const figure of figures) {
    if (!enabled.has(figure.id) || (figure.turns && !pointed)) continue;
    if (figure.id === "Shapes/Line") {
      const value = bend(strokes);
      if (value < 0.09)
        found.push({
          figure,
          distance: value / 3,
          axis: [strokes[0][0], strokes[0].at(-1)!],
        });
      continue;
    }
    for (const template of templatesOf(figure)) {
      if (figure.turns)
        for (const { way, cloud } of ways)
          found.push({
            figure,
            distance: distance(cloud, template),
            axis: way,
          });
      else {
        // Letters have usual proportions. Shapes are drawn in any.
        const stretch =
          figure.group === "Shapes"
            ? 0
            : Math.abs(Math.log(drawn.aspect / template.aspect)) * 0.02;
        found.push({
          figure,
          distance: distance(drawn, template) + stretch,
        });
      }
    }
  }
  const seen = new Set<string>();
  return found
    .sort((a, b) => a.distance - b.distance)
    .filter(({ figure }) => !seen.has(figure.id) && seen.add(figure.id));
}
