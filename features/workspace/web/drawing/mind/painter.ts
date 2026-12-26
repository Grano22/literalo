import type { MindData } from "../../../../../packages/shared/mind";
import { dashes } from "../markup";
import { overlap, type Box } from "../path";
import { faceOf, lineHeight } from "../text";
import { layoutOf } from "./layout";
import type { Mark } from "./node";

export type Canvas = {
  context: CanvasRenderingContext2D;
  /** Where the map starts on the canvas, and how large it is painted. */
  x: number;
  y: number;
  k: number;
  /** The part of the map that has to be painted. */
  box: Box;
  /** The topic whose words are in a field above the board. */
  hidden?: number;
  /** While these are shown to others, the rest stays in the background. */
  light?: ReadonlySet<number>;
  picture(mark: Extract<Mark, { type: "icon" | "image" }>, k: number): void;
};
/** The same small drawings are painted on many topics. */
const paths = new Map<string, Path2D>();
function pathOf(d: string) {
  let path = paths.get(d);
  if (!path) {
    // A large map has thousands, and all of them are painted at once.
    if (paths.size > 20_000) paths.clear();
    paths.set(d, (path = new Path2D(d)));
  }
  return path;
}
/** Paints only what the box touches, however large the map is. */
export function paintMind(mind: MindData, canvas: Canvas) {
  const { context, box, hidden, light } = canvas;
  const k = canvas.k * (mind.scale ?? 1);
  // Reading a font is slow, and neighbours mostly have the same one.
  let font = "";
  for (const { x, y, ink, marks, topic } of layoutOf(mind).groups) {
    if (!overlap(ink, box)) continue;
    const [left, top] = [canvas.x + x * k, canvas.y + y * k];
    const dim = light && !(topic && light.has(topic));
    if (dim) context.globalAlpha = 0.14;
    for (const mark of marks) {
      if (mark.type === "text") {
        const { size, text, color, align, face, middle } = mark;
        // Nobody can read it that small.
        if (size * k < 2.5 || (mark.main && topic === hidden)) continue;
        context.setTransform(k, 0, 0, k, left, top);
        const next = faceOf(face, size);
        if (next !== font) context.font = font = next;
        context.textAlign = align;
        context.fillStyle = color;
        const step = size * lineHeight;
        const first = middle - (text.length * step) / 2 + step * 0.77;
        text.forEach((line, i) => {
          if (mark.halo) {
            context.strokeStyle = "white";
            context.lineWidth = 6;
            context.strokeText(line, mark.x, first + i * step);
          }
          context.fillText(line, mark.x, first + i * step);
        });
        continue;
      }
      const by = mark.type === "path" ? k * (mark.k ?? 1) : k;
      context.setTransform(
        by,
        0,
        0,
        by,
        left + (mark.x ?? 0) * k,
        top + (mark.y ?? 0) * k,
      );
      if (mark.type !== "path") {
        canvas.picture(mark, k);
        font = "";
        continue;
      }
      const { d, fill, stroke, width = 1, dash } = mark;
      const path = (mark.path ??= pathOf(d));
      if (fill) {
        context.fillStyle = fill;
        context.fill(path);
      }
      if (stroke) {
        context.strokeStyle = stroke;
        context.lineWidth = width;
        if (dash) context.setLineDash(dashes[dash].map((x) => x * width));
        context.stroke(path);
        if (dash) context.setLineDash([]);
      }
    }
    if (dim) context.globalAlpha = 1;
  }
}
