import { z } from "zod";
import { figureOf } from "./figures";
import { boundaryOf, formatOf, type Format, type Region } from "./formats";
import { boundsOf, cornersOf, flatten, pathPattern } from "./path";
import { board, inkOf, readable, type Geometry, type Piece } from "./pieces";
import { font, lineHeight } from "./text";

export type Board = { pieces: Piece[]; format?: Format; region?: Region };
const file = z.strictObject({
  version: z.literal(2),
  format: z.string().max(100).optional(),
  region: z
    .strictObject({
      x: z.number(),
      y: z.number(),
      scale: z.number().min(0.01).max(10_000),
    })
    .optional(),
  pieces: board,
});
const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
const unescape = (text: string) =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
const round = (value: number) => Math.round(value * 100) / 100;
export const dashes = { dashed: [3, 2.4], dotted: [0.01, 2] };

function words(
  { text, size }: Geometry,
  x: number,
  middle: number,
  color: string,
  anchor = "middle",
) {
  if (!text.length) return "";
  const step = size * lineHeight;
  const top = middle - (text.length * step) / 2 + step * 0.77;
  const lines = text.map(
    (line, i) =>
      `<tspan x="${round(x)}" y="${round(top + i * step)}">${escape(line)}</tspan>`,
  );
  return `<text font-size="${round(size)}" fill="${color}" text-anchor="${anchor}">${lines.join("")}</text>`;
}
function draw(piece: Piece, geometry: Geometry) {
  const { d } = geometry;
  const line = (piece: { color: string; stroke: number; dash?: string }) => {
    const dash = dashes[piece.dash as keyof typeof dashes];
    return `stroke="${piece.color}" stroke-width="${piece.stroke}"${dash ? ` stroke-dasharray="${dash.map((x) => round(x * piece.stroke)).join(" ")}"` : ""}`;
  };
  if (piece.type === "link") {
    const { x, y } = geometry.middle!;
    const label = words(geometry, x, y, piece.color).replace(
      "<text",
      '<text stroke="#ffffff" stroke-width="6" paint-order="stroke"',
    );
    return `<path d="${d}" fill="none" ${line(piece)}/>${geometry.heads ? `<path d="${geometry.heads}" fill="${piece.color}"/>` : ""}${label}`;
  }
  const { width, height, x, y, angle } = piece;
  const [cx, cy] = [width / 2, height / 2];
  let body = "";
  if (piece.type === "shape")
    body = `<path d="${d}" fill="${(geometry.closed && piece.fill) || "none"}" ${line(piece)}${piece.soft ? ' opacity="0.4"' : ""}/>${words(geometry, cx, cy, readable(geometry.closed ? piece.fill : undefined))}`;
  else if (piece.type === "note")
    body = `<path d="${d}" fill="${piece.fill}"/>${words(geometry, cx, cy, readable(piece.fill))}`;
  else if (piece.type === "text")
    body = words(geometry, 0, cy, piece.color, "start");
  else
    body = `<path d="${d}" fill="#ffffff" stroke="#bccdc7" stroke-width="1.5"/>${words(geometry, 0, -14, "#506460", "start")}`;
  const turn = angle
    ? ` rotate(${round(angle)} ${round(cx)} ${round(cy)})`
    : "";
  return `<g transform="translate(${round(x)} ${round(y)})${turn}">${body}</g>`;
}
/** Writes a plain SVG that also keeps the board for later changes. */
export function toSvg(
  { pieces, format, region = { x: 0, y: 0, scale: 1 } }: Board,
  title: string,
  geometry: (id: number) => Geometry,
) {
  const ink = boundsOf(
    pieces.flatMap((x) => cornersOf(inkOf(x, geometry(x.id)))),
  );
  const box = format
    ? boundaryOf(format, region)
    : {
        x: Math.floor(ink.x - 8),
        y: Math.floor(ink.y - 8),
        width: Math.ceil(ink.width + 16),
        height: Math.ceil(ink.height + 16),
      };
  const kept = JSON.stringify({
    version: 2,
    ...(format && { format: format.id, region }),
    pieces,
  });
  const body = pieces.map((x) => draw(x, geometry(x.id))).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[box.x, box.y, box.width, box.height].map(round).join(" ")}" width="${(format ?? box).width}" height="${(format ?? box).height}" stroke-linecap="round" stroke-linejoin="round" font-family="${font}"><title>${escape(title)}</title><metadata id="literalo-drawing">${escape(kept)}</metadata>${body}</svg>`;
}
/** Returns nothing for files that the designer did not write. */
export function fromSvg(svg: string): Board | undefined {
  const [, kept] =
    /<metadata id="literalo-drawing">([^<]*)<\/metadata>/.exec(svg) ?? [];
  if (!kept) return;
  try {
    return read(JSON.parse(unescape(kept)));
  } catch {
    return;
  }
}
export function read(value: unknown): Board {
  if (Array.isArray(value)) return { pieces: board.parse(value.map(old)) };
  const { pieces, format, region } = file.parse(value);
  return { pieces, format: formatOf(format), region };
}
/** The first designer kept paths and texts with places of their own. */
const first = z.union([
  z.strictObject({
    id: z.number(),
    d: z.string().regex(pathPattern),
    color: z.string(),
    width: z.number(),
    fill: z.number(),
    figure: z.string().optional(),
  }),
  z.strictObject({
    id: z.number(),
    text: z.string(),
    x: z.number(),
    y: z.number(),
    size: z.number(),
    color: z.string(),
  }),
]);
const light = (color: string, part: number) =>
  "#" +
  [1, 3, 5]
    .map((i) =>
      Math.round(255 - (255 - parseInt(color.slice(i, i + 2), 16)) * part)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
function old(value: unknown): Piece {
  const shape = first.parse(value);
  const { id, color } = shape;
  if ("text" in shape) {
    const { x, y, text, size } = shape;
    const height = size * lineHeight;
    const width = Math.max(1, text.length * size * 0.56);
    const top = y - size;
    return {
      type: "text",
      id,
      z: id,
      x,
      y: top,
      width,
      height,
      text,
      size,
      color,
    };
  }
  const { d, fill, width: stroke } = shape;
  const { x, y, width, height } = boundsOf(flatten(d).flat());
  const figure = figureOf(shape.figure);
  const plain = figure && !figure.turns && figure.name !== "Line";
  return {
    type: "shape",
    id,
    z: id,
    x,
    y,
    width: Math.max(width, 1),
    height: Math.max(height, 1),
    color,
    stroke,
    size: 20,
    ink: d,
    ...(plain && { figure: figure.id }),
    ...(fill && d.includes("Z") && { fill: light(color, fill) }),
  };
}
