import type { MindData } from "../../../../../packages/shared/mind";
import { iconMarkup, iconOf } from "../icons";
import type { Embedded } from "../images";
import { dashes, escape, round, wordMarkup } from "../markup";
import { layoutOf } from "./layout";
import type { Mark } from "./node";

const halo = '<text stroke="#ffffff" stroke-width="6" paint-order="stroke"';
function draw(mark: Mark, images: Embedded) {
  if (mark.type === "text") {
    const { x, middle, color, align, face } = mark;
    const words = wordMarkup(mark, x, middle, color, align, face);
    return mark.halo ? words.replace("<text", halo) : words;
  }
  const { x = 0, y = 0 } = mark;
  const place = `translate(${round(x)} ${round(y)})`;
  if (mark.type === "icon") {
    const { icon, color, width, height } = mark;
    const data = iconOf(icon);
    return data
      ? `<g transform="${place}">${iconMarkup(data, { color }, round(width), round(height))}</g>`
      : "";
  }
  if (mark.type === "image") {
    const by = mark.width / (images.get(mark.asset)?.width ?? 1);
    return images.has(mark.asset)
      ? `<use href="#picture-${mark.asset}" transform="${place} scale(${Math.round(by * 1e4) / 1e4})"/>`
      : "";
  }
  const { d, fill = "none", stroke, width = 1, dash, k = 1 } = mark;
  const line = stroke ? ` stroke="${stroke}" stroke-width="${width}"` : "";
  const gaps = dash
    ? ` stroke-dasharray="${dashes[dash].map((x) => round(x * width)).join(" ")}"`
    : "";
  const move =
    x || y || k !== 1
      ? ` transform="${place}${k === 1 ? "" : ` scale(${round(k)})`}"`
      : "";
  return `<path d="${d}" fill="${fill}"${line}${gaps}${move}/>`;
}
/** A map as a part of an SVG file. Topics keep their links and notes. */
export function mindMarkup(mind: MindData, images: Embedded) {
  const { groups, nodes } = layoutOf(mind);
  const body = groups.map(({ x, y, marks, topic }) => {
    const { note, href, text } = nodes.get(topic ?? 0)?.topic ?? {};
    const title = note ? `<title>${escape(note)}</title>` : "";
    // Words in one line speak for themselves.
    const label =
      topic && (note || marks.some((x) => x.type === "text" && x.text[1]))
        ? ` role="group" aria-label="${escape(text ?? "")}"`
        : "";
    const group = `<g transform="translate(${round(x)} ${round(y)})"${label}>${title}${marks.map((x) => draw(x, images)).join("")}</g>`;
    return href
      ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${group}</a>`
      : group;
  });
  const { scale = 1 } = mind;
  return scale === 1
    ? body.join("")
    : `<g transform="scale(${Math.round(scale * 1e4) / 1e4})">${body.join("")}</g>`;
}
