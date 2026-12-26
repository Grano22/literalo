import { tintOf } from "./table/look";
import type { Editor } from "./editor";
import { layoutOf } from "./mind/layout";
import { boundsOf, cornersOf, type Point } from "./path";
import { outerOf } from "./pieces";

/** A small picture of the whole board that shows and moves the view. */
export class Minimap {
  private context: CanvasRenderingContext2D;
  private timer?: ReturnType<typeof setTimeout>;
  private scale = 1;
  private left = 0;
  private top = 0;
  constructor(
    private canvas: HTMLCanvasElement,
    private editor: Editor,
  ) {
    this.context = canvas.getContext("2d")!;
  }
  /** Often called, but painted a few times per second at most. */
  update = () => {
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      this.paint();
    }, 120);
  };
  stop() {
    clearTimeout(this.timer);
  }
  private paint() {
    const { canvas, context, editor } = this;
    const { scene, view, boundary } = editor;
    const pieces = scene.all();
    const whole = boundsOf([
      ...cornersOf(view.box),
      ...(pieces.length ? cornersOf(scene.bounds(pieces)) : []),
      ...(boundary ? cornersOf(boundary) : []),
    ]);
    const { width, height } = canvas;
    this.scale =
      Math.min(width / (whole.width || 1), height / (whole.height || 1)) * 0.94;
    this.left = whole.x - (width / this.scale - whole.width) / 2;
    this.top = whole.y - (height / this.scale - whole.height) / 2;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, width, height);
    const { scale } = this;
    context.setTransform(
      scale,
      0,
      0,
      scale,
      -this.left * scale,
      -this.top * scale,
    );
    context.lineWidth = 1.5 / scale;
    if (boundary) {
      context.strokeStyle = "#6b7f79";
      const { x, y, width, height } = boundary;
      context.strokeRect(x, y, width, height);
    }
    for (const piece of pieces) {
      if (piece.type === "link") continue;
      const { x, y, width, height } = outerOf(piece);
      const fill = "fill" in piece && piece.fill;
      if (piece.type === "frame") {
        context.strokeStyle = "#a3b5af";
        context.strokeRect(x, y, width, height);
        continue;
      }
      if (piece.type === "mind") {
        const { scale: by = 1 } = piece;
        for (const node of layoutOf(piece).nodes.values()) {
          context.fillStyle = node.style.branch;
          context.fillRect(
            x + node.x * by,
            y + node.y * by,
            node.width * by,
            node.height * by,
          );
        }
        continue;
      }
      if (piece.type === "table") {
        context.fillStyle = "#dce9e5";
        context.fillRect(x, y, width, height);
        context.fillStyle = tintOf(piece);
        context.fillRect(x, y, width, height / piece.rows.length);
        continue;
      }
      // White would not be seen on the white map.
      const seen = fill && fill.toLowerCase() !== "#ffffff";
      context.fillStyle = seen ? fill : "#b7c9c3";
      context.fillRect(x, y, width, height);
    }
    const { x, y, width: w, height: h } = view.box;
    context.strokeStyle = "#0f968b";
    context.lineWidth = 3 / scale;
    context.strokeRect(x, y, w, h);
  }
  /** Shows the place that was pressed. */
  go({ x, y }: Point) {
    const { canvas, scale, left, top } = this;
    const box = canvas.getBoundingClientRect();
    const by = canvas.width / box.width / scale;
    this.editor.view.center({
      x: left + (x - box.left) * by,
      y: top + (y - box.top) * by,
    });
  }
}
