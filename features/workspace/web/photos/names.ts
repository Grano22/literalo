import type { Mode, Report } from "./inspect";
import type { Look } from "./engine";

/** Translated words for what the readers of files found. */
export const modes: Record<Mode, string> = {
  gray: $localize`Grayscale`,
  indexed: $localize`Indexed colors`,
  rgb: $localize`RGB`,
  ycc: $localize`RGB, stored as YCbCr`,
  cmyk: $localize`CMYK`,
};
export function modeOf({ mode, alpha, palette }: Report) {
  if (!mode) return "";
  const name =
    mode === "indexed" && palette
      ? $localize`Indexed, ${palette.length}:count: colors`
      : modes[mode];
  return alpha ? $localize`${name}:mode: with transparency` : name;
}
/** Numbers in EXIF that stand for something. */
const programs = [
  "",
  $localize`Manual`,
  $localize`Automatic`,
  $localize`Aperture priority`,
  $localize`Shutter priority`,
  $localize`Creative`,
  $localize`Action`,
  $localize`Portrait`,
  $localize`Landscape`,
];
const metering = [
  "",
  $localize`Average`,
  $localize`Center weighted`,
  $localize`Spot`,
  $localize`Several spots`,
  $localize`Pattern`,
  $localize`Partial`,
];
export const programOf = (value: unknown) => programs[Number(value)] ?? "";
export const meteringOf = (value: unknown) => metering[Number(value)] ?? "";
export const flashOf = (value: unknown) =>
  typeof value !== "number"
    ? ""
    : value & 1
      ? $localize`Fired`
      : $localize`Did not fire`;
export const balanceOf = (value: unknown) =>
  value === 0 ? $localize`Automatic` : value === 1 ? $localize`Manual` : "";

type Slider = {
  key: Exclude<
    {
      [K in keyof Look]: Look[K] extends number ? K : never;
    }[keyof Look],
    "gridSize"
  >;
  name: string;
  min: number;
  max: number;
  step: number;
};
const even = { min: -1, max: 1, step: 0.01 };
export const sliders: Slider[] = [
  { key: "exposure", name: $localize`Exposure`, min: -4, max: 4, step: 0.05 },
  { key: "brightness", name: $localize`Brightness`, ...even },
  { key: "contrast", name: $localize`Contrast`, ...even },
  { key: "gamma", name: $localize`Gamma`, min: 0.2, max: 4, step: 0.05 },
  { key: "highlights", name: $localize`Highlights`, ...even },
  { key: "shadows", name: $localize`Shadows`, ...even },
  { key: "saturation", name: $localize`Saturation`, ...even },
  { key: "temperature", name: $localize`Temperature`, ...even },
  { key: "tint", name: $localize`Tint`, ...even },
  { key: "hue", name: $localize`Hue`, min: -180, max: 180, step: 1 },
];
export const channelNames: Record<Look["channel"], string> = {
  all: $localize`All colors`,
  gray: $localize`Grayscale`,
  red: $localize`Red`,
  green: $localize`Green`,
  blue: $localize`Blue`,
  alpha: $localize`Transparency`,
  clipped: $localize`Lost details`,
};
export const gridNames: Record<Look["grid"], string> = {
  none: $localize`No grid`,
  pixels: $localize`Pixels`,
  thirds: $localize`Thirds`,
  squares: $localize`Squares`,
};
/** Kinds of elements in a vector picture. */
const kinds: Record<string, string> = {
  g: $localize`Group`,
  svg: $localize`Picture inside`,
  a: $localize`Link`,
  path: $localize`Path`,
  rect: $localize`Rectangle`,
  circle: $localize`Circle`,
  ellipse: $localize`Ellipse`,
  line: $localize`Line`,
  polyline: $localize`Line with corners`,
  polygon: $localize`Polygon`,
  text: $localize`Text`,
  image: $localize`Picture`,
  use: $localize`Copy`,
  foreignObject: $localize`HTML`,
};
export const kindOf = (tag: string) =>
  Object.hasOwn(kinds, tag) ? kinds[tag] : tag;
