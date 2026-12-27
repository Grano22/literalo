import { z } from "zod";
import { figureOf } from "./figures";
import { boundaryOf, formatOf, type Format, type Region } from "./formats";
import {
  boardFile,
  keptIn,
  pathPattern,
} from "../../../../packages/shared/board";
import { boundsOf, cornersOf, flatten } from "./path";
import { iconMarkup, iconOf } from "./icons";
import type { Embedded } from "./images";
import { keyOf, paperEdge } from "./papers";
import { captionOf, roundness } from "./caption";
import { cardUi } from "./cards";
import { mindMarkup } from "./mind/markup";
import { marksOf } from "./marks";
import { left } from "./pads";
import { shade } from "./peel";
import {
  board,
  inkOf,
  isPicture,
  lettersAt,
  signAt,
  signSize,
  strip,
  inkColor,
  type Geometry,
  type Piece,
} from "./pieces";
import { mix } from "./colors";
import { system } from "./fonts";
import { markupOf } from "./ui";
import { tableMarkup } from "./table/markup";
import { dashes, escape, round, wordMarkup as words } from "./markup";
import { lineHeight } from "./text";

export type Board = { pieces: Piece[]; format?: Format; region?: Region };
/** An arrow that leaves its place, around zero. */
export const signPath = "M-3.5 3.5 3.5-3.5M-2-3.5H3.5V2";
export const signColor = "#0a6b60";

function draw(piece: Piece, geometry: Geometry, images: Embedded) {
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
  const text = () => {
    if (piece.type === "ui" || piece.type === "card") return "";
    if (piece.type === "mind" || piece.type === "table") return "";
    if (piece.type === "frame")
      return words(geometry, 0, -14, "#506460", "left");
    const { align, x, middle, color } = lettersAt(piece, geometry);
    return words(geometry, x, middle, color, align, piece);
  };
  let body = "";
  if (piece.type === "shape")
    body = `<path d="${d}" fill="${(geometry.closed && piece.fill) || "none"}" ${line(piece)}${piece.soft ? ' opacity="0.4"' : ""}/>`;
  else if (piece.type === "note")
    body = `<path d="${d}" fill="${piece.fill}"${piece.stroke ? " " + line({ color: piece.color ?? inkColor, stroke: piece.stroke, dash: piece.dash }) : ""}/>`;
  else if (piece.type === "pad") {
    for (let i = Math.min(4, left(piece)); i > 0; i--)
      body += `<rect x="${round(i * 0.8)}" y="${i * 3}" width="${round(width - i * 1.6)}" height="${round(height)}" fill="${shade(piece.fill, i % 2 ? 0.8 : 0.9)}"/>`;
    body += `<path d="${d}" fill="${piece.fill}"/><rect width="${round(width)}" height="${round(height * strip)}" fill="${shade(piece.fill, 0.9)}"/>`;
  } else if (piece.type === "frame")
    body = `<path d="${d}" fill="#ffffff" stroke="#bccdc7" stroke-width="1.5"/>`;
  if (piece.type === "icon") {
    const data = iconOf(piece.icon);
    if (data) body = iconMarkup(data, piece, round(width), round(height));
  }
  if (piece.type === "image" || piece.type === "pdf") {
    const key = keyOf(piece);
    const by = width / (images.get(key)?.width ?? 1);
    if (images.has(key))
      body = `<use href="#picture-${key}" transform="scale(${Math.round(by * 1e4) / 1e4})"/>`;
    if (piece.type === "pdf")
      body += `<rect width="${round(width)}" height="${round(height)}" fill="none" stroke="${paperEdge}"/>`;
  }
  const ribbon = isPicture(piece) && piece.ribbon;
  const box = ribbon && captionOf(piece, geometry);
  if (box)
    body += `<rect x="${round(box.x)}" y="${round(box.y)}" width="${round(box.width)}" height="${round(box.height)}" rx="${roundness}" fill="${ribbon}"/>`;
  if (piece.type === "mind") body = mindMarkup(piece, images);
  if (piece.type === "table") body = tableMarkup(piece);
  if (piece.type === "ui") body = markupOf(piece);
  else if (piece.type === "card") body = markupOf(cardUi(piece));
  else body += text();
  for (const mark of marksOf(piece, geometry)) {
    const { x, y, width, height, size, fill, inset } = mark;
    if (fill)
      body += `<rect x="${round(x)}" y="${round(y)}" width="${round(width)}" height="${round(height)}" rx="${round(height * 0.3)}" fill="${fill}"/>`;
    const middle = y + height / 2 - size * 0.05;
    const line = { text: [mark.text], size };
    body += words(line, x + inset, middle, mark.color, "left", mark);
  }
  if (piece.href) {
    const { x, y } = signAt(piece);
    body = `<a href="${escape(piece.href)}" target="_blank" rel="noopener noreferrer">${body}<g transform="translate(${round(x)} ${round(y)})"><circle r="${signSize}" fill="${signColor}"/><path d="${signPath}" fill="none" stroke="#ffffff" stroke-width="1.8"/></g></a>`;
  }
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
  /** Rules that carry the fonts. */
  rules = "",
  images: Embedded = new Map(),
) {
  const ink = boundsOf(
    pieces.flatMap((x) => {
      const marks = x.type === "link" ? [] : marksOf(x, geometry(x.id));
      return cornersOf(inkOf(x, geometry(x.id), marks));
    }),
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
  const body = pieces.map((x) => draw(x, geometry(x.id), images)).join("");
  // Each picture is stored once, however often it is shown.
  const pictures = [...images].map(
    ([asset, { href, width, height }]) =>
      `<image id="picture-${asset}" width="${round(width)}" height="${round(height)}" preserveAspectRatio="none" href="${escape(href)}"/>`,
  );
  const defs = pictures.length ? `<defs>${pictures.join("")}</defs>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${[box.x, box.y, box.width, box.height].map(round).join(" ")}" width="${(format ?? box).width}" height="${(format ?? box).height}" stroke-linecap="round" stroke-linejoin="round" font-family="${system}"><title>${escape(title)}</title><metadata id="literalo-drawing">${escape(kept)}</metadata>${rules && `<style>${rules}</style>`}${defs}${body}</svg>`;
}
/** Returns nothing for files that the designer did not write. */
export function fromSvg(svg: string): Board | undefined {
  try {
    const kept = keptIn(svg);
    return kept === undefined ? undefined : read(kept);
  } catch {
    return;
  }
}
export function read(value: unknown): Board {
  if (Array.isArray(value)) return { pieces: board.parse(value.map(old)) };
  const { pieces, format, region } = boardFile.parse(value);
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
    ...(fill && d.includes("Z") && { fill: mix(color, fill) }),
  };
}
