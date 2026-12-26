import type { Box, Point } from "../path";
import type { View } from "../view";
import { bodyOf } from "../../../../../packages/shared/table";
import { indexAt, layoutOf, type Area, type Table } from "./layout";

/** What the pointer can take or press at a table. */
export type Grip = {
  type:
    | "corner"
    | "row"
    | "column"
    | "width"
    | "height"
    | "insert-row"
    | "insert-column"
    | "add-row"
    | "add-column";
  index: number;
};
export type Grips = {
  at(point: Point): Grip | undefined;
  paint(context: CanvasRenderingContext2D): void;
  over?: Grip;
  area?: Area;
  kind?: "cells" | "rows" | "columns";
};
/** Sizes on the screen, whatever the zoom is. */
const [gap, thick, near] = [7, 14, 5];
const accent = "#0f968b";

/** The bars at the edges of a table. When it is tiny, there are none. */
export function gripsOf(
  table: Table,
  view: View,
  below = 0,
): Grips | undefined {
  const { scale } = view;
  if (table.size * scale < 5) return;
  const { xs, ys } = layoutOf(table);
  const start = view.toScreen(table);
  const [wide, high] = [table.width * scale, table.height * scale];
  const last = { row: table.rows.length, column: table.columns.length };
  const body = bodyOf(table);
  const at = {
    left: start.x - gap - thick,
    top: start.y - gap - thick,
    right: start.x + wide + gap,
    bottom: start.y + high + gap + below * scale,
  };
  const inside = (value: number, from: number, size: number) =>
    value >= from && value <= from + size;
  /** The border that is close to a place, and never the first one. */
  const border = (starts: number[], value: number) => {
    const local = value / scale;
    const index = indexAt(starts, local);
    const [from, to] = [starts[index], starts[index + 1]];
    if (Math.abs(to - local) * scale <= near) return index + 1;
    if (Math.abs(local - from) * scale <= near) return index;
  };
  const grips: Grips = {
    at({ x, y }) {
      const [dx, dy] = [x - start.x, y - start.y];
      const [across, down] = [inside(dx, 0, wide), inside(dy, 0, high)];
      const top = inside(y, at.top, thick + gap - 1);
      const left = inside(x, at.left, thick + gap - 1);
      if (top && left) return { type: "corner", index: 0 };
      // Between two bars something can be added.
      if (top && inside(dx, -near, wide + near * 2)) {
        const index = border(xs, dx);
        const from = table.side ? 1 : 0;
        if (index !== undefined && index >= from)
          return { type: "insert-column", index };
        return { type: "column", index: indexAt(xs, dx / scale) };
      }
      if (left && inside(dy, -near, high + near * 2)) {
        const index = border(ys, dy);
        if (index !== undefined && index >= body.from && index <= body.to)
          return { type: "insert-row", index };
        return { type: "row", index: indexAt(ys, dy / scale) };
      }
      if (down && inside(x, at.right, thick))
        return { type: "add-column", index: last.column };
      if (across && inside(y, at.bottom, thick))
        return { type: "add-row", index: last.row };
      if (down && inside(dx, 0, wide + near)) {
        const index = border(xs, dx);
        if (index) return { type: "width", index: index - 1 };
      }
      if (across && inside(dy, 0, high + near)) {
        const index = border(ys, dy);
        if (index) return { type: "height", index: index - 1 };
      }
    },
    paint(context) {
      const { over, area, kind } = grips;
      const bar = (box: Box, strong: boolean, warm: boolean) => {
        context.fillStyle = strong ? accent : warm ? "#a8d5cd" : "#dbe6e2";
        context.beginPath();
        context.roundRect(box.x, box.y, box.width, box.height, 4);
        context.fill();
      };
      const is = (type: Grip["type"], index = 0) =>
        over?.type === type && over.index === index;
      const plus = ({ x, y }: Point, color: string, size = 4) => {
        context.strokeStyle = color;
        context.lineWidth = 1.8;
        context.beginPath();
        context.moveTo(x - size, y);
        context.lineTo(x + size, y);
        context.moveTo(x, y - size);
        context.lineTo(x, y + size);
        context.stroke();
      };
      const dots = (x: number, y: number, color: string, upright: boolean) => {
        context.fillStyle = color;
        for (const a of [-5, 0, 5])
          for (const b of [-2, 2]) {
            context.beginPath();
            const [dx, dy] = upright ? [b, a] : [a, b];
            context.arc(x + dx, y + dy, 1.1, 0, 7);
            context.fill();
          }
      };
      const box = view.box;
      const seen = (starts: number[], from: number, size: number) => ({
        first: indexAt(starts, from),
        last: indexAt(starts, from + size),
      });
      const columns = seen(xs, box.x - table.x, box.width);
      const rows = seen(ys, box.y - table.y, box.height);
      const mine = (kinds: string, index: number, from?: number, to?: number) =>
        kind === kinds && index >= from! && index <= to!;
      for (let i = columns.first; i <= columns.last; i++) {
        const width = (xs[i + 1] - xs[i]) * scale - 2;
        if (width < 6) continue;
        const x = start.x + xs[i] * scale + 1;
        const strong = mine("columns", i, area?.left, area?.right);
        bar({ x, y: at.top, width, height: thick }, strong, is("column", i));
        if (width > 24)
          dots(
            x + width / 2,
            at.top + thick / 2,
            strong ? "white" : "#5d7871",
            false,
          );
      }
      for (let i = rows.first; i <= rows.last; i++) {
        const height = (ys[i + 1] - ys[i]) * scale - 2;
        if (height < 6) continue;
        const y = start.y + ys[i] * scale + 1;
        const strong = mine("rows", i, area?.top, area?.bottom);
        bar({ x: at.left, y, width: thick, height }, strong, is("row", i));
        if (height > 20)
          dots(
            at.left + thick / 2,
            y + height / 2,
            strong ? "white" : "#5d7871",
            true,
          );
      }
      bar(
        { x: at.left, y: at.top, width: thick, height: thick },
        false,
        is("corner"),
      );
      const side = { x: at.right, y: start.y, width: thick, height: high };
      const foot = { x: start.x, y: at.bottom, width: wide, height: thick };
      for (const [type, box, index] of [
        ["add-column", side, last.column],
        ["add-row", foot, last.row],
      ] as const) {
        const warm = is(type, index);
        bar(box, false, warm);
        const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        plus(middle, warm ? "#0a4f47" : "#5d7871");
      }
      if (over?.type === "insert-column" || over?.type === "insert-row") {
        const upright = over.type === "insert-column";
        const x = upright
          ? start.x + xs[over.index] * scale
          : at.left + thick / 2;
        const y = upright
          ? at.top + thick / 2
          : start.y + ys[over.index] * scale;
        context.strokeStyle = accent;
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(
          upright ? x : start.x + wide,
          upright ? start.y + high : y,
        );
        context.stroke();
        context.fillStyle = accent;
        context.beginPath();
        context.arc(x, y, 9, 0, 7);
        context.fill();
        plus({ x, y }, "white");
      }
    },
  };
  return grips;
}
