import type { Point } from "./path";

/** A sheet of which one corner is lifted and folded over. */
export type Fold = {
  /** What still lies flat, and what shows its back. */
  flat: Point[];
  flap: Point[];
  /** A point on the crease, and the way from the corner to where it went. */
  middle: Point;
  way: Point;
  far: number;
};
/**
 * Folds a sheet so that one corner comes to lie on another point. The crease
 * runs through the middle between both, at a right angle.
 */
export function fold(
  width: number,
  height: number,
  corner: Point,
  to: Point,
): Fold | undefined {
  const far = Math.hypot(to.x - corner.x, to.y - corner.y);
  if (far < 1) return;
  const way = { x: (to.x - corner.x) / far, y: (to.y - corner.y) / far };
  const middle = { x: (corner.x + to.x) / 2, y: (corner.y + to.y) / 2 };
  const side = ({ x, y }: Point) =>
    (x - middle.x) * way.x + (y - middle.y) * way.y;
  const flat: Point[] = [];
  const flap: Point[] = [];
  const sheet = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  sheet.forEach((a, i) => {
    const b = sheet[(i + 1) % 4];
    const [from, next] = [side(a), side(b)];
    if (from >= 0) flat.push(a);
    // What lies beyond the crease is mirrored at it.
    else flap.push({ x: a.x - 2 * from * way.x, y: a.y - 2 * from * way.y });
    if (from < 0 !== next < 0) {
      const t = from / (from - next);
      const cut = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      flat.push(cut);
      flap.push(cut);
    }
  });
  return { flat, flap, middle, way, far };
}
/**
 * Where a corner goes when the sheet is pulled. Paper does not stretch, so
 * pulling away from the sheet lifts the corner inwards as well.
 */
export function lifted(
  { width, height }: { width: number; height: number },
  grip: Point,
  by: Point,
) {
  const right = grip.x > width / 2;
  const corner = { x: right ? width : 0, y: height };
  const inward = right ? -by.x : by.x;
  const x = inward < 0 ? -inward * 0.45 : inward;
  const y = by.y > 0 ? by.y * 0.7 : -by.y;
  // The glue holds the upper edge.
  const far = Math.hypot(x, y) || 1;
  const most = Math.min(1, (height * 0.95) / far);
  return {
    corner,
    to: {
      x: corner.x + (right ? -x : x) * most,
      y: corner.y - Math.max(y, x * 0.5) * most,
    },
  };
}
export function shade(color: string, by: number) {
  const part = (i: number) =>
    Math.max(0, Math.min(255, parseInt(color.slice(i, i + 2), 16) * by));
  return `rgb(${[1, 3, 5].map((i) => Math.round(part(i))).join(" ")})`;
}

type Context = CanvasRenderingContext2D;
function trace(context: Context, points: Point[]) {
  context.beginPath();
  for (const { x, y } of points) context.lineTo(x, y);
  context.closePath();
}
/** Paints a sheet with its fold. The writing is cut where the sheet is. */
export function paintSheet(
  context: Context,
  sheet: { width: number; height: number; fill: string },
  lift: { corner: Point; to: Point } | undefined,
  write: () => void,
) {
  const { width, height, fill } = sheet;
  const folded = lift && fold(width, height, lift.corner, lift.to);
  const soft = (blur: number, down: number, color: string) => {
    // Shadows are not scaled by the canvas itself.
    const { a, b } = context.getTransform();
    const k = Math.hypot(a, b);
    context.shadowColor = color;
    context.shadowBlur = blur * k;
    context.shadowOffsetY = down * k;
  };
  if (!folded) {
    context.save();
    soft(14, 8, "rgb(23 48 42 / 28%)");
    context.fillStyle = fill;
    context.fillRect(0, 0, width, height);
    context.restore();
    return write();
  }
  const { flat, flap, middle, way, far } = folded;
  const along = (from: number, to: number) =>
    context.createLinearGradient(
      middle.x + way.x * from,
      middle.y + way.y * from,
      middle.x + way.x * to,
      middle.y + way.y * to,
    );
  context.save();
  context.fillStyle = fill;
  if (flat.length > 2) {
    trace(context, flat);
    context.fill();
    context.clip();
    write();
    const dark = along(0, far * 0.75);
    dark.addColorStop(0, "rgb(23 48 42 / 24%)");
    dark.addColorStop(1, "rgb(23 48 42 / 0%)");
    context.fillStyle = dark;
    context.fillRect(0, 0, width, height);
  }
  context.restore();
  context.save();
  soft(10, 5, "rgb(23 48 42 / 30%)");
  const back = along(0, far / 2);
  back.addColorStop(0, shade(fill, 0.78));
  back.addColorStop(0.25, shade(fill, 1.03));
  back.addColorStop(0.6, shade(fill, 0.95));
  back.addColorStop(1, shade(fill, 0.88));
  context.fillStyle = back;
  trace(context, flap);
  context.fill();
  context.restore();
}

type Lift = { corner: Point; to: Point };
type Flight = Lift & {
  id: number;
  start: number;
  /** How far the sheet is from where it will lie. */
  from: Point;
  tilt: number;
};
const time = 320;
/** Swings a little beyond the end and comes back. */
const landing = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Everything that moves by itself for a moment: lifted and flying sheets. */
export class Sheets {
  /** The stack whose top note is being lifted. */
  lifting?: Lift & { id: number };
  private back?: { start: number; from: Point };
  private flight?: Flight;
  constructor(private repaint: (id: number) => void) {}
  get flying() {
    return this.flight?.id;
  }
  lift(id: number, lift: Lift) {
    const before = this.lifting?.id;
    this.lifting = { id, ...lift };
    this.back = undefined;
    if (before !== id) this.repaint(id);
  }
  /** Lays the sheet back onto its stack. */
  release() {
    if (!this.lifting) return;
    if (still()) return this.drop();
    this.back = { start: performance.now(), from: this.lifting.to };
  }
  drop() {
    const id = this.lifting?.id;
    this.lifting = this.back = undefined;
    if (id) this.repaint(id);
  }
  /** Lets a new note swing to its place. */
  fly(id: number, from: Point, lift?: Lift) {
    const before = this.flight?.id;
    this.flight = undefined;
    if (before) this.repaint(before);
    if (still()) return;
    const none = { corner: { x: 0, y: 0 }, to: { x: 0, y: 0 } };
    const tilt = lift && lift.corner.x > 0 ? 7 : -7;
    this.flight = {
      ...(lift ?? none),
      id,
      from,
      tilt,
      start: performance.now(),
    };
    this.repaint(id);
  }
  /** The state for this frame, and whether another frame is needed. */
  step(now = performance.now()) {
    if (this.back && this.lifting) {
      const t = Math.min(1, (now - this.back.start) / 200);
      const { corner, id } = this.lifting;
      const { from } = this.back;
      const by = (1 - t) ** 3;
      this.lifting = {
        id,
        corner,
        to: {
          x: corner.x + (from.x - corner.x) * by,
          y: corner.y + (from.y - corner.y) * by,
        },
      };
      if (t === 1) this.drop();
    }
    const { flight } = this;
    if (!flight) return { busy: !!this.back };
    const t = Math.min(1, Math.max(0, (now - flight.start) / time));
    if (t === 1) {
      this.flight = undefined;
      this.repaint(flight.id);
      return { busy: !!this.back };
    }
    const rest = 1 - landing(t);
    const { corner, to, from, tilt, id } = flight;
    const flat = Math.max(0, 1 - t * 1.6) ** 2;
    return {
      busy: true,
      flight: {
        id,
        by: { x: from.x * rest, y: from.y * rest },
        tilt: tilt * rest,
        grow: 1 + 0.05 * Math.sin(Math.PI * t),
        lift: {
          corner,
          to: {
            x: corner.x + (to.x - corner.x) * flat,
            y: corner.y + (to.y - corner.y) * flat,
          },
        },
      },
    };
  }
}
