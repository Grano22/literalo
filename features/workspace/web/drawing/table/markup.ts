import { dashes, round, wordMarkup } from "../markup";
import { layoutOf, type Table } from "./layout";
import { cornerOf, edgeOf, fillOf, outlined, strokesOf, wordsAt } from "./look";

/** The table as a part of an SVG file. */
export function tableMarkup(table: Table) {
  const layout = layoutOf(table);
  const { xs, ys } = layout;
  const { width, height } = table;
  const corner = round(cornerOf(table));
  const rect = (x: number, y: number, w: number, h: number, rest: string) =>
    `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" ${rest}/>`;
  const dashed = (width: number) =>
    table.dash
      ? ` stroke-dasharray="${dashes[table.dash].map((x) => round(x * width)).join(" ")}"`
      : "";
  let body = "";
  table.rows.forEach((row, i) => {
    let from = 0;
    let fill = fillOf(table, i, 0);
    const count = table.columns.length;
    for (let column = 1; column <= count; column++) {
      const next = column < count ? fillOf(table, i, column) : undefined;
      if (next === fill) continue;
      const wide = xs[column] - xs[from];
      body += rect(xs[from], ys[i], wide, ys[i + 1] - ys[i], `fill="${fill}"`);
      [from, fill] = [column, next!];
    }
  });
  const area = {
    ...{ top: 0, bottom: table.rows.length - 1 },
    ...{ left: 0, right: table.columns.length - 1 },
  };
  for (const { from, to, width, color, strong } of strokesOf(
    table,
    layout,
    area,
  ))
    body += `<path d="M${from.map(round).join(" ")} L${to.map(round).join(" ")}" stroke="${color}" stroke-width="${width}" stroke-linecap="butt"${strong ? "" : dashed(width)}/>`;
  table.rows.forEach((_, row) =>
    layout.text[row].forEach((text, column) => {
      if (!text.length) return;
      const words = wordsAt(table, layout, row, column);
      const { x, middle, color, align, face, size } = words;
      body += wordMarkup({ text, size }, x, middle, color, align, face);
    }),
  );
  if (corner) {
    const id = "table-" + table.id;
    const shape = rect(0, 0, width, height, `rx="${corner}"`);
    body = `<clipPath id="${id}">${shape}</clipPath><g clip-path="url(#${id})">${body}</g>`;
  }
  if (outlined(table)) {
    const stroke = table.stroke ?? 1;
    body += rect(
      ...([0, 0, width, height] as const),
      `rx="${corner}" fill="none" stroke="${edgeOf(table)}" stroke-width="${stroke}"${dashed(stroke)}`,
    );
  }
  return body;
}
