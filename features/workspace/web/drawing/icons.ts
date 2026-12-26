import { z } from "zod";

/** Free icon sets. The files are prepared by scripts/library.mjs. */
export const iconSets = [
  { id: "lucide", name: "Lucide", license: "ISC" },
  { id: "tabler", name: "Tabler", license: "MIT" },
  { id: "ph", name: "Phosphor", license: "MIT" },
  { id: "simple-icons", name: "Simple Icons", license: "CC0" },
  { id: "logos", name: "SVG Logos", license: "CC0" },
] as const;
export type IconSet = (typeof iconSets)[number]["id"];
/** How many icons one file holds, because nobody needs a whole set. */
export const perFile = 80;
/** A set and a name, such as lucide:server. */
export const iconPattern = /^[a-z-]{1,20}:[a-z0-9-]{1,80}$/;

const shapes = z.array(z.tuple([z.string(), z.number(), z.number()]));
export type IconData = { body: string; width: number; height: number };
const once = <T>(run: (key: string) => Promise<T>) => {
  const all = new Map<string, Promise<T>>();
  return (key: string) => {
    let one = all.get(key);
    if (!one) {
      all.set(key, (one = run(key)));
      // The next use tries again.
      one.catch(() => all.delete(key));
    }
    return one;
  };
};
async function get(path: string) {
  const response = await fetch("/library/icons/" + path + ".json");
  if (!response.ok) throw Error(path);
  return response.json();
}
export const namesOf = once(async (set) =>
  z.array(z.string()).parse(await get(set + "/index")),
);
const fileOf = once(async (path) => shapes.parse(await get(path)));
const known = new Map<string, IconData>();
/** The icon, once it was loaded. */
export const iconOf = (icon: string) => known.get(icon);
/** Loads an icon. Unknown ones give nothing. */
export const loadIcon = once(async (icon) => {
  const [set, name] = icon.split(":");
  if (!iconSets.some(({ id }) => id === set)) return;
  const place = (await namesOf(set)).indexOf(name);
  if (place < 0) return;
  const file = await fileOf(set + "/" + Math.floor(place / perFile));
  const [body, width, height] = file[place % perFile];
  const data = { body, width, height };
  known.set(icon, data);
  return data;
});
/** Finds names that hold all words. Those that start with them come first. */
export function search(names: string[], query: string) {
  const words = query
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean);
  if (!words.length) return names;
  const rank = (name: string) =>
    name === words.join("-") ? 0 : name.startsWith(words[0]) ? 1 : 2;
  return names
    .filter((name) => words.every((word) => name.includes(word)))
    .sort((a, b) => rank(a) - rank(b) || a.length - b.length);
}

const attribute = (value: string) =>
  value.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export type IconLook = { color?: string; tile?: string };
/** The part of a tile that its icon fills. */
const inner = 0.58;
/** An icon as a part of an SVG file, with a colored tile behind it if any. */
export function iconMarkup(
  { body, width, height }: IconData,
  { color = "#17302a", tile }: IconLook,
  w: number,
  h: number,
) {
  const part = tile ? inner : 1;
  const [iw, ih] = [w * part, h * part];
  const icon = `<svg x="${(w - iw) / 2}" y="${(h - ih) / 2}" width="${iw}" height="${ih}" viewBox="0 0 ${width} ${height}" color="${attribute(tile ? "#ffffff" : color)}">${body}</svg>`;
  return tile
    ? `<rect width="${w}" height="${h}" rx="${Math.min(w, h) * 0.17}" fill="${attribute(tile)}"/>${icon}`
    : icon;
}
/** A square picture of an icon that can be shown and painted. */
export function iconPicture(data: IconData, look: IconLook) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="96" height="96" viewBox="0 0 96 96">${iconMarkup(data, look, 96, 96)}</svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
