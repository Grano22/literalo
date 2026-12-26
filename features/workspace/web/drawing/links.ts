import { figureOf } from "./figures";
import {
  centerOf,
  cornersOf,
  flatten,
  holds,
  type Box,
  type Point,
} from "./path";
import {
  geometryOf,
  outerOf,
  toLocal,
  toWorld,
  type Boxed,
  type End,
  type Geometry,
  type Of,
  type Piece,
} from "./pieces";

/** Top, right, bottom and left. */
export const ways: Point[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];
export const sideOf = ({ width, height }: Box, side: number): Point => ({
  x: (width / 2) * (1 + ways[side].x),
  y: (height / 2) * (1 + ways[side].y),
});

/** Where the way from the center to a point leaves a piece. */
export function border(piece: Boxed, toward: Point) {
  const local = toLocal(piece, toward);
  const center = { x: piece.width / 2, y: piece.height / 2 };
  const way = { x: local.x - center.x, y: local.y - center.y };
  const geometry = geometryOf(piece);
  const box = cornersOf({ ...piece, x: 0, y: 0 });
  const outline =
    piece.type === "shape" && figureOf(piece.figure) && geometry.closed
      ? geometry.lines
      : [[...box, box[0]]];
  let far = 0;
  for (const stroke of outline)
    for (let i = 1; i < stroke.length; i++) {
      const [a, b] = [stroke[i - 1], stroke[i]];
      const [ex, ey] = [b.x - a.x, b.y - a.y];
      const cross = way.x * ey - way.y * ex;
      if (!cross) continue;
      const [ax, ay] = [a.x - center.x, a.y - center.y];
      const t = (ax * ey - ay * ex) / cross;
      const u = (ax * way.y - ay * way.x) / cross;
      // Two lines meet where the middle of a side often is.
      if (t > far && u > -1e-6 && u < 1 + 1e-6) far = t;
    }
  return toWorld(piece, {
    x: center.x + way.x * far,
    y: center.y + way.y * far,
  });
}
const straighten = ({ x, y }: Point): Point =>
  Math.abs(x) >= Math.abs(y)
    ? { x: Math.sign(x) || 1, y: 0 }
    : { x: 0, y: Math.sign(y) };

type Tip = { point: Point; way: Point; box?: Box };
/** Attaches one end and tells in which direction the line leaves. */
function attach(
  end: End,
  piece: Boxed | undefined,
  other: Point,
  straight: boolean,
): Tip {
  if (!piece) {
    const way = straighten({ x: other.x - end.x, y: other.y - end.y });
    return { point: { x: end.x, y: end.y }, way };
  }
  const center = centerOf(piece);
  const box = outerOf(piece);
  let { side } = end;
  if (side === undefined) {
    if (straight) {
      const point = border(piece, other);
      return { point, way: { x: 0, y: 0 }, box };
    }
    const local = toLocal(piece, other);
    const x = (local.x - piece.width / 2) / piece.width;
    const y = (local.y - piece.height / 2) / piece.height;
    side = Math.abs(x) >= Math.abs(y) ? (x < 0 ? 3 : 1) : y < 0 ? 0 : 2;
  }
  const point = border(piece, toWorld(piece, sideOf(piece, side)));
  const way = straighten({ x: point.x - center.x, y: point.y - center.y });
  return { point, way, box };
}
const add = (a: Point, way: Point, by: number): Point => ({
  x: a.x + way.x * by,
  y: a.y + way.y * by,
});
/** Tries all simple ways in right angles and takes the best one. */
function elbow(a: Tip, b: Tip): Point[] {
  const space = 26;
  const s = add(a.point, a.way, space);
  const e = add(b.point, b.way, space);
  const boxes = [a.box, b.box].filter((x) => x !== undefined);
  const xs = [(s.x + e.x) / 2, s.x, e.x];
  const ys = [(s.y + e.y) / 2, s.y, e.y];
  for (const { x, y, width, height } of boxes) {
    xs.push(x - space, x + width + space);
    ys.push(y - space, y + height + space);
  }
  const candidates = [
    ...xs.map((x) => [s, { x, y: s.y }, { x, y: e.y }, e]),
    ...ys.map((y) => [s, { x: s.x, y }, { x: e.x, y }, e]),
  ];
  const cost = (way: Point[]) => {
    const all = tidy([a.point, ...way, b.point]);
    let sum = all.length * 30;
    for (let i = 1; i < all.length; i++) {
      const [p, q] = [all[i - 1], all[i]];
      sum += Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
      for (const box of boxes)
        if (
          Math.max(p.x, q.x) > box.x + 1 &&
          Math.min(p.x, q.x) < box.x + box.width - 1 &&
          Math.max(p.y, q.y) > box.y + 1 &&
          Math.min(p.y, q.y) < box.y + box.height - 1
        )
          sum += 2000;
    }
    return sum;
  };
  let best = candidates[0];
  let least = Infinity;
  for (const way of candidates) {
    const sum = cost(way);
    if (sum < least) [best, least] = [way, sum];
  }
  return tidy([a.point, ...best, b.point]);
}
/** Drops points that do not change the direction. */
function tidy(points: Point[]) {
  const kept: Point[] = [];
  for (const point of points) {
    const [a, b] = [kept.at(-2), kept.at(-1)];
    if (b && Math.hypot(b.x - point.x, b.y - point.y) < 0.01) continue;
    if (
      a &&
      b &&
      ((Math.abs(a.x - b.x) < 0.01 && Math.abs(b.x - point.x) < 0.01) ||
        (Math.abs(a.y - b.y) < 0.01 && Math.abs(b.y - point.y) < 0.01)) &&
      (b.x - a.x) * (point.x - b.x) + (b.y - a.y) * (point.y - b.y) > 0
    )
      kept.pop();
    kept.push(point);
  }
  return kept;
}
const text = ({ x, y }: Point) =>
  Math.round(x * 100) / 100 + " " + Math.round(y * 100) / 100;
export function connect(
  link: Of<"link">,
  find: (id?: number) => Piece | undefined,
): Geometry {
  const pieceOf = (end: End) => {
    const piece = find(end.piece);
    return piece?.type === "link" ? undefined : piece;
  };
  const [from, to] = [pieceOf(link.from), pieceOf(link.to)];
  const middleOf = (end: End, piece?: Boxed) => {
    if (!piece) return end;
    return end.side === undefined
      ? centerOf(piece)
      : toWorld(piece, sideOf(piece, end.side));
  };
  const straight = link.route === "straight";
  let a = attach(link.from, from, middleOf(link.to, to), straight);
  let b = attach(link.to, to, middleOf(link.from, from), straight);
  // Inside one another, lines between the borders would point the wrong way.
  if (a.box && !b.box && holds(a.box, { ...b.point, width: 0, height: 0 }))
    a = { ...a, box: undefined };
  const ends: [Point, Point] = [a.point, b.point];
  const size = 7 + link.stroke * 2.2;
  let d = "";
  let tips: [Point, Point];
  if (link.route === "curved") {
    const far = Math.hypot(b.point.x - a.point.x, b.point.y - a.point.y);
    const pull = Math.min(Math.max(far * 0.45, 20), 260);
    const [p, q] = [add(a.point, a.way, pull), add(b.point, b.way, pull)];
    const start = link.heads[0] ? add(a.point, a.way, size * 0.7) : a.point;
    const stop = link.heads[1] ? add(b.point, b.way, size * 0.7) : b.point;
    d = `M${text(start)} C${text(p)} ${text(q)} ${text(stop)}`;
    tips = [p, q];
  } else {
    const points = straight ? ends : elbow(a, b);
    tips = [points[1] ?? b.point, points.at(-2) ?? a.point];
    const back = (tip: Point, next: Point, head: boolean) => {
      const far = Math.hypot(next.x - tip.x, next.y - tip.y);
      const by = head ? Math.min(size * 0.7, far) / (far || 1) : 0;
      return {
        x: tip.x + (next.x - tip.x) * by,
        y: tip.y + (next.y - tip.y) * by,
      };
    };
    d =
      "M" +
      [
        back(a.point, tips[0], link.heads[0]),
        ...points.slice(1, -1),
        back(b.point, tips[1], link.heads[1]),
      ]
        .map(text)
        .join(" L");
  }
  const lines = flatten(d);
  return {
    d,
    lines,
    closed: false,
    text: link.text ? link.text.split("\n") : [],
    size: 16,
    ends,
    middle: halfway(lines[0]),
    heads: link.heads
      .map((on, i) => (on ? head(ends[i], tips[i], size) : ""))
      .filter(Boolean)
      .join(" "),
  };
}
function halfway(points: Point[]) {
  const far = (i: number) =>
    Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  let left = 0;
  for (let i = 1; i < points.length; i++) left += far(i) / 2;
  for (let i = 1; i < points.length; i++) {
    const step = far(i);
    if (left <= step) {
      const [a, b] = [points[i - 1], points[i]];
      const t = left / (step || 1);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= step;
  }
  return points[0];
}
/** A filled triangle at the end of a line. */
function head(tip: Point, next: Point, size: number) {
  const far = Math.hypot(next.x - tip.x, next.y - tip.y) || 1;
  const [x, y] = [(next.x - tip.x) / far, (next.y - tip.y) / far];
  const wing = (way: number) => ({
    x: tip.x + x * size * 1.2 - y * way * size * 0.55,
    y: tip.y + y * size * 1.2 + x * way * size * 0.55,
  });
  return `M${text(tip)} L${text(wing(1))} L${text(wing(-1))} Z`;
}
