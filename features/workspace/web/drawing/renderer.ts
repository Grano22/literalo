import { boxOf, inside, type Shape } from "./drawing";
import type { Box, Point } from "./path";
import { paper } from "./drawing";
import type { Scene } from "./scene";

const paths = new WeakMap<Shape, Path2D>();
function pathOf(shape: Extract<Shape, { d: string }>) {
  let path = paths.get(shape);
  if (!path) paths.set(shape, (path = new Path2D(shape.d)));
  return path;
}
export type Pen = { color: string; width: number };
/** A shape on its way to another box. It is only stored at the end. */
export type Preview = { shape: Shape; to: Box };

/**
 * Paints on two layers. The lower one holds the finished shapes and repaints
 * only what changed. The upper one holds what follows the pointer, so drawing
 * stays fast however much is below.
 */
export class Renderer {
  private lower: CanvasRenderingContext2D;
  private upper: CanvasRenderingContext2D;
  private scale = 1;
  private dirty?: { left: number; top: number; right: number; bottom: number };
  private frame = 0;
  private stale = false;
  private pen?: Pen & { from: Point; last: Point };
  private preview?: Preview;
  private frameBox?: Box;
  constructor(
    base: HTMLCanvasElement,
    top: HTMLCanvasElement,
    private scene: Scene,
  ) {
    this.lower = base.getContext("2d")!;
    this.upper = top.getContext("2d")!;
    scene.changed = (areas) => {
      for (const area of areas) this.invalidate(area);
    };
  }
  /** Fits both layers to the pixels of the screen. */
  resize(width: number, ratio: number) {
    const scale = (width * ratio) / paper.width;
    if (!scale || scale === this.scale) return;
    this.scale = scale;
    for (const { canvas } of [this.lower, this.upper]) {
      canvas.width = Math.round(paper.width * scale);
      canvas.height = Math.round(paper.height * scale);
    }
    this.invalidate({ x: 0, y: 0, ...paper });
    this.refresh();
  }
  stop() {
    cancelAnimationFrame(this.frame);
  }
  private schedule() {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.paint();
      if (this.stale) this.decorate();
    });
  }
  /** Marks an area. Many changes in one frame become one repaint. */
  private invalidate({ x, y, width, height }: Box) {
    // Whole pixels, because half painted edges would add up.
    const left = Math.floor(x * this.scale) - 1;
    const top = Math.floor(y * this.scale) - 1;
    const right = Math.ceil((x + width) * this.scale) + 1;
    const bottom = Math.ceil((y + height) * this.scale) + 1;
    const old = this.dirty;
    this.dirty = {
      left: Math.max(0, Math.min(left, old?.left ?? left)),
      top: Math.max(0, Math.min(top, old?.top ?? top)),
      right: Math.max(right, old?.right ?? right),
      bottom: Math.max(bottom, old?.bottom ?? bottom),
    };
    this.schedule();
  }
  private refresh() {
    this.stale = true;
    this.schedule();
  }
  private paint() {
    if (!this.dirty) return;
    const { left, top, right, bottom } = this.dirty;
    this.dirty = undefined;
    const [context, scale] = [this.lower, this.scale];
    const [width, height] = [right - left, bottom - top];
    if (width <= 0 || height <= 0) return;
    context.save();
    context.beginPath();
    context.rect(left, top, width, height);
    context.clip();
    context.clearRect(left, top, width, height);
    context.scale(scale, scale);
    const area = {
      x: left / scale,
      y: top / scale,
      width: width / scale,
      height: height / scale,
    };
    for (const shape of this.scene.within(area))
      if (shape.id !== this.preview?.shape.id) this.draw(context, shape);
    context.restore();
  }
  private draw(context: CanvasRenderingContext2D, shape: Shape, to?: Box) {
    const from = to && boxOf(shape);
    if ("text" in shape) {
      const size = from ? (shape.size * to.height) / from.height : shape.size;
      context.fillStyle = shape.color;
      context.font = size + "px system-ui, sans-serif";
      context.fillText(
        shape.text,
        to?.x ?? shape.x,
        to ? to.y + size : shape.y,
      );
      return;
    }
    let path = pathOf(shape);
    if (from) {
      // Moves the path and not the pen, so lines keep their width.
      const sx = from.width > 1 ? to.width / from.width : 1;
      const sy = from.height > 1 ? to.height / from.height : 1;
      const moved = new Path2D();
      moved.addPath(
        path,
        new DOMMatrix([sx, 0, 0, sy, to.x - from.x * sx, to.y - from.y * sy]),
      );
      path = moved;
    }
    const solid = inside(shape);
    if (solid) {
      context.globalAlpha = solid;
      context.fillStyle = shape.color;
      context.fill(path);
      context.globalAlpha = 1;
    }
    context.lineCap = context.lineJoin = "round";
    context.strokeStyle = shape.color;
    context.lineWidth = shape.width;
    context.stroke(path);
  }
  /** Starts a line that grows with the pointer. */
  begin(pen: Pen, point: Point) {
    this.pen = { ...pen, from: point, last: point };
    this.extend([point]);
  }
  /** Adds only the new part of the line, whatever its length. */
  extend(points: Point[]) {
    if (!this.pen) return;
    const context = this.upper;
    context.save();
    context.scale(this.scale, this.scale);
    context.lineCap = context.lineJoin = "round";
    context.strokeStyle = this.pen.color;
    context.lineWidth = this.pen.width;
    context.beginPath();
    context.moveTo(this.pen.from.x, this.pen.from.y);
    for (const point of points) {
      const { last } = this.pen;
      const middle = { x: (last.x + point.x) / 2, y: (last.y + point.y) / 2 };
      context.quadraticCurveTo(last.x, last.y, middle.x, middle.y);
      this.pen.from = middle;
      this.pen.last = point;
    }
    context.stroke();
    context.restore();
  }
  /** Removes the growing line in the frame that shows the finished one. */
  end() {
    this.pen = undefined;
    this.refresh();
  }
  /** Shows a frame around a shape, and the shape itself while it moves. */
  select(box?: Box, preview?: Preview) {
    const before = this.preview?.shape;
    if (before !== preview?.shape)
      for (const shape of [before, preview?.shape])
        if (shape) this.invalidate(edge(boxOf(shape), shape));
    this.preview = preview;
    this.frameBox = preview?.to ?? box;
    this.refresh();
  }
  private decorate() {
    if (this.pen) return;
    this.stale = false;
    const context = this.upper;
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    context.save();
    context.scale(this.scale, this.scale);
    if (this.preview) this.draw(context, this.preview.shape, this.preview.to);
    if (this.frameBox) {
      const { x, y, width, height } = this.frameBox;
      context.strokeStyle = "#0f968b";
      context.lineWidth = 2.5;
      context.setLineDash([9, 7]);
      context.strokeRect(x - 12, y - 12, width + 24, height + 24);
      context.setLineDash([]);
      context.fillStyle = "white";
      context.beginPath();
      context.arc(x + width + 12, y + height + 12, 11, 0, 7);
      context.fill();
      context.stroke();
    }
    context.restore();
  }
}
const edge = ({ x, y, width, height }: Box, shape: Shape): Box => {
  const by = "width" in shape ? shape.width / 2 + 1 : 1;
  return {
    x: x - by,
    y: y - by,
    width: width + by * 2,
    height: height + by * 2,
  };
};
