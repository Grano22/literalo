import { spansOf, type Span } from "../../../../../packages/shared/table";
import { dashes } from "../markup";
import type { Box } from "../path";
import { faceOf, lineHeight, textWidth, underlined } from "../text";
import { indexAt, layoutOf, type Place, type Table } from "./layout";
import { cornerOf, edgeOf, fillOf, outlined, strokesOf, wordsAt } from "./look";

/** Paints only the cells in a box, so the size of a table costs nothing. */
export function paintTable(
  context: CanvasRenderingContext2D,
  table: Table,
  /** What has to be painted, from the corner of the table. */
  box: Box,
  k: number,
  /** The cell whose words are being written. */
  hidden?: Place,
) {
  const layout = layoutOf(table);
  const { xs, ys } = layout;
  const { width, height } = table;
  const area = {
    top: indexAt(ys, box.y),
    bottom: indexAt(ys, box.y + box.height),
    left: indexAt(xs, box.x),
    right: indexAt(xs, box.x + box.width),
  };
  const corner = cornerOf(table);
  context.save();
  if (corner) {
    context.beginPath();
    context.roundRect(0, 0, width, height, corner);
    context.clip();
  }
  // Neighbours with one color are one box, so no seams can be seen.
  for (let row = area.top; row <= area.bottom; row++) {
    const [y, end] = [ys[row], ys[row + 1]];
    let from = area.left;
    let fill = fillOf(table, row, from);
    for (let column = from + 1; column <= area.right + 1; column++) {
      const next =
        column <= area.right ? fillOf(table, row, column) : undefined;
      if (next === fill) continue;
      context.fillStyle = fill;
      const over = 0.5 / k;
      context.fillRect(
        xs[from],
        y,
        xs[column] - xs[from] + over,
        end - y + over,
      );
      [from, fill] = [column, next!];
    }
  }
  context.lineCap = "butt";
  for (const { from, to, width, color, strong } of strokesOf(
    table,
    layout,
    area,
  )) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.setLineDash(
      table.dash && !strong ? dashes[table.dash].map((x) => x * width) : [],
    );
    context.beginPath();
    context.moveTo(...from);
    context.lineTo(...to);
    context.stroke();
  }
  context.setLineDash([]);
  // Nobody can read it that small.
  if (layout.largest * k >= 3) {
    let face = "";
    const spans = spansOf(table);
    const drawn = new Set<Span>();
    for (let y = area.top; y <= area.bottom; y++) {
      for (let x = area.left; x <= area.right; x++) {
        const span = spans.at(y, x);
        // Once, also when its first cell is out of sight.
        if (span && drawn.has(span)) continue;
        if (span) drawn.add(span);
        const { row, column } = span ?? { row: y, column: x };
        if (!layout.text[row][column].length) continue;
        if (hidden?.row === row && hidden.column === column) continue;
        if (layout.sizes[row][column] * k < 3) continue;
        const words = wordsAt(table, layout, row, column);
        const { size } = words;
        const step = size * lineHeight;
        const font = faceOf(words.face, size);
        if (font !== face) context.font = face = font;
        context.fillStyle = words.color;
        context.textAlign = words.align;
        const top = words.middle - (words.text.length * step) / 2 + step * 0.77;
        words.text.forEach((line, i) =>
          context.fillText(line, words.x, top + i * step),
        );
        for (const mark of ["underline", "strike"] as const) {
          if (!words.face[mark]) continue;
          words.text.forEach((line, i) => {
            const wide = textWidth(line, size, words.face);
            const left = { left: 0, center: wide / 2, right: wide }[
              words.align
            ];
            const y = top + i * step + underlined[mark] * size;
            const thick = underlined.thick * size;
            context.fillRect(words.x - left, y, wide, thick);
          });
        }
      }
    }
  }
  context.restore();
  if (!outlined(table)) return;
  context.strokeStyle = edgeOf(table);
  context.lineWidth = table.stroke ?? 1;
  context.setLineDash(
    table.dash ? dashes[table.dash].map((x) => x * context.lineWidth) : [],
  );
  context.beginPath();
  context.roundRect(0, 0, width, height, corner);
  context.stroke();
  context.setLineDash([]);
}
