import { boxOf, moved, resize, type Shape } from "./drawing";
import { smooth, thin, type Box, type Point } from "./path";
import type { Pen, Renderer } from "./renderer";
import type { Scene } from "./scene";

export type ToolId = "pen" | "select" | "text" | "eraser";
/** What a tool may use. It knows nothing about the page around the paper. */
export type Board = {
  scene: Scene;
  renderer: Renderer;
  style: () => Pen & { fill: number };
  selected: () => number | null;
  select: (id: number | null) => void;
  drawn: (id: number, points: Point[]) => void;
  write: (point: Point) => void;
  /** The reach of a finger or mouse in units of the paper. */
  slack: number;
};
/** Each tool answers the pointer in its own way. A new one is added below. */
export interface Tool {
  down(point: Point): void;
  drag?(points: Point[]): void;
  up?(): void;
}

function pen({ scene, renderer, style, drawn }: Board): Tool {
  let points: Point[] = [];
  return {
    down(point) {
      points = [point];
      renderer.begin(style(), point);
    },
    drag(next) {
      for (const point of next) points.push(point);
      renderer.extend(next);
    },
    up() {
      const id = scene.nextId();
      points = thin(points);
      scene.commit([{ after: { id, d: smooth(points), ...style() } }]);
      renderer.end();
      drawn(id, points);
    },
  };
}
function select(board: Board): Tool {
  const { scene, renderer, slack } = board;
  let held: { shape: Shape; box: Box; from: Point; corner: boolean } | null;
  let to: Box | null = null;
  return {
    down(from) {
      const current = scene.get(board.selected());
      const box = current && boxOf(current);
      const corner =
        !!box &&
        Math.hypot(
          box.x + box.width + 12 - from.x,
          box.y + box.height + 12 - from.y,
        ) <
          slack + 8;
      const shape = corner ? current : scene.at(from, slack);
      board.select(shape?.id ?? null);
      held = shape ? { shape, box: boxOf(shape), from, corner } : null;
      to = null;
    },
    drag(points) {
      if (!held) return;
      const { shape, box, from, corner } = held;
      const point = points.at(-1)!;
      const [x, y] = [point.x - from.x, point.y - from.y];
      to = corner
        ? {
            ...box,
            width: Math.max(8, box.width + x),
            height: Math.max(8, box.height + y),
          }
        : moved(box, x, y);
      renderer.select(undefined, { shape, to });
    },
    up() {
      if (held && to) {
        const after = resize(held.shape, held.box, to);
        renderer.select(boxOf(after));
        scene.commit([{ before: held.shape, after }]);
      }
      held = to = null;
    },
  };
}
function eraser({ scene, slack }: Board): Tool {
  let last: Point | undefined;
  const erase = (point: Point) => {
    const before = scene.at(point, slack);
    if (before) scene.commit([{ before }]);
  };
  return {
    down(point) {
      erase((last = point));
    },
    drag(points) {
      // A fast pointer jumps, so the way between is searched as well.
      for (const point of points) {
        const from = last ?? point;
        const steps = Math.ceil(
          Math.hypot(point.x - from.x, point.y - from.y) / (slack || 1),
        );
        for (let i = 1; i <= steps; i++)
          erase({
            x: from.x + ((point.x - from.x) * i) / steps,
            y: from.y + ((point.y - from.y) * i) / steps,
          });
        last = point;
      }
    },
  };
}
export const createTools = (board: Board): Record<ToolId, Tool> => ({
  pen: pen(board),
  select: select(board),
  text: { down: board.write },
  eraser: eraser(board),
});
