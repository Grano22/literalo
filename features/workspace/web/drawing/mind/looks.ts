import {
  symbols,
  type LineShape,
  type MindData,
  type SymbolId,
  type Topic,
  type TopicShape,
} from "../../../../../packages/shared/mind";
import { inkColor, mix, readable } from "../colors";

/** How topics of one level look. A branch gives them its color. */
type Look = {
  /** Filled, lightly filled, only a border, or just letters. */
  fill: "solid" | "tint" | "outline" | "bare";
  shape: TopicShape;
  size: number;
  bold?: true;
};
export type Theme = {
  id: string;
  /** The center. */
  color: string;
  /** One for each main branch, again from the start when there are more. */
  branches: string[];
  levels: [Look, Look, Look];
  line: LineShape;
};
const levels = (
  center: Partial<Look>,
  main: Partial<Look>,
  below: Partial<Look>,
): Theme["levels"] => [
  { fill: "solid", shape: "round", size: 24, bold: true, ...center },
  { fill: "solid", shape: "round", size: 17, ...main },
  { fill: "bare", shape: "line", size: 14, ...below },
];
export const themes: Theme[] = [
  {
    id: "meadow",
    color: "#0a5a50",
    branches: [
      "#12806f",
      "#2f6fc4",
      "#c2560c",
      "#7a4fc0",
      "#b3365b",
      "#7a7a12",
    ],
    levels: levels({ shape: "pill" }, {}, {}),
    line: "curve",
  },
  {
    id: "harbor",
    color: "#12355b",
    branches: ["#1f5fbf", "#0f7f93", "#4a55b8", "#2b7a5f", "#5c6b7a"],
    levels: levels({}, { fill: "tint" }, { fill: "bare", shape: "none" }),
    line: "round",
  },
  {
    id: "ember",
    color: "#7a1f12",
    branches: ["#b93a16", "#a85a00", "#9c2f56", "#8a4b2c", "#75620a"],
    levels: levels(
      { shape: "ellipse" },
      { shape: "pill" },
      { fill: "tint", shape: "pill" },
    ),
    line: "taper",
  },
  {
    id: "orchard",
    color: "#2d5016",
    branches: ["#3f7d20", "#a8450f", "#8a6a00", "#8c2f39", "#1d7264"],
    levels: levels(
      { shape: "round" },
      { fill: "outline", shape: "round" },
      { fill: "bare", shape: "line" },
    ),
    line: "taper",
  },
  {
    id: "plum",
    color: "#46206b",
    branches: ["#7a3fb5", "#b02d7f", "#4a55c4", "#8b4a9c", "#a13a4f"],
    levels: levels(
      { shape: "hexagon" },
      { fill: "tint", shape: "pill" },
      { fill: "outline", shape: "pill" },
    ),
    line: "curve",
  },
  {
    id: "confetti",
    color: "#1d2b4f",
    branches: [
      "#c93a5b",
      "#b85c00",
      "#7d7300",
      "#22804a",
      "#1c74b8",
      "#7847c2",
    ],
    levels: levels(
      { shape: "pill" },
      { shape: "pill" },
      { fill: "tint", shape: "round" },
    ),
    line: "curve",
  },
  {
    id: "graphite",
    color: "#22282b",
    branches: ["#4b565b"],
    levels: levels(
      { shape: "box" },
      { fill: "outline", shape: "box" },
      { fill: "bare", shape: "none" },
    ),
    line: "elbow",
  },
  {
    id: "blueprint",
    color: "#0d3b8c",
    branches: ["#0d5fd1", "#0b7a8f"],
    levels: levels(
      { shape: "box" },
      { shape: "box" },
      { fill: "outline", shape: "box" },
    ),
    line: "elbow",
  },
];
export const themeOf = (id: string) =>
  themes.find((x) => x.id === id) ?? themes[0];

/** Everything about the look of one topic. */
export type Style = {
  shape: TopicShape;
  fill?: string;
  /** The border, or the line below the words. */
  edge?: string;
  /** The color of the lines to and from it. */
  branch: string;
  color: string;
  size: number;
  font?: string;
  bold?: true;
  italic?: true;
  /** The widest a line of words gets before it breaks. */
  most: number;
  px: number;
  py: number;
};
type Frame = Pick<MindData, "theme" | "font" | "compact">;
/** Most topics look like many others, so they share one style. */
const styles = new Map<string, Style>();
export function styleOf(
  mind: Frame,
  topic: Topic,
  level: number,
  branch: string,
): Style {
  const { shape, fill, letterColor, size, bold, italic } = topic;
  const key = `${mind.theme}|${mind.font}|${mind.compact}|${Math.min(level, 2)}|${branch}|${shape}|${fill}|${letterColor}|${size}|${bold}|${italic}`;
  let style = styles.get(key);
  if (!style) {
    if (styles.size > 5000) styles.clear();
    styles.set(key, (style = newStyle(mind, topic, level, branch)));
  }
  return style;
}
/** The style of a cell in a table, whose fill is always seen. */
const cells = new WeakMap<Style, Style>();
export function cellOf(style: Style) {
  let cell = cells.get(style);
  if (!cell)
    cells.set(style, (cell = { ...style, shape: "box", edge: "#ffffff" }));
  return cell;
}
function newStyle(
  mind: Frame,
  topic: Topic,
  level: number,
  branch: string,
): Style {
  const theme = themeOf(mind.theme);
  const look = theme.levels[Math.min(level, 2)];
  const shape = topic.shape ?? look.shape;
  // The line below the words stands for a filled place.
  const open = shape === "none" || shape === "line";
  const fill =
    topic.fill ??
    (open || look.fill === "bare"
      ? undefined
      : look.fill === "solid"
        ? branch
        : look.fill === "tint"
          ? mix(branch, 0.14)
          : "#ffffff");
  const outlined = look.fill === "outline" || (topic.shape && !fill);
  const size = topic.size ?? look.size;
  const edges = { diamond: 2.2, ellipse: 1.5, hexagon: 1.4 } as Record<
    string,
    number
  >;
  const wide = edges[shape] ?? 1;
  const bare = !fill && !outlined;
  const tight = mind.compact ? 0.7 : 1;
  return {
    shape,
    fill,
    edge: shape === "line" || outlined ? branch : undefined,
    branch,
    color: topic.letterColor ?? (fill ? readable(fill) : inkColor),
    size,
    font: mind.font,
    bold: (topic.bold ?? look.bold) ? true : undefined,
    italic: topic.italic,
    most: size * (level ? 17 : 14),
    px: size * (bare ? 0.35 : 0.85) * wide * tight,
    py: size * (bare ? 0.28 : 0.5) * wide * tight,
  };
}

/** Small pictures in a square of 20, drawn here for this board. */
export type Art = {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
}[];
const disc = "M10 1a9 9 0 1 1 0 18a9 9 0 1 1 0-18Z";
const on = (color: string, d: string): Art => [
  { d: disc, fill: color },
  { d, stroke: "#ffffff", width: 2 },
];
const hues = {
  red: "#c4314b",
  orange: "#d06500",
  yellow: "#d9a400",
  green: "#1f8a5b",
  blue: "#2468c9",
  purple: "#7a4fc0",
};
const flag = (color: string): Art => [
  { d: "M5 2v17", stroke: "#5c6b67", width: 1.8 },
  { d: "M5.5 2.5c4-2 6 2 11 0v8.5c-5 2-7-2-11 0Z", fill: color },
];
const star = (color: string): Art => [
  {
    d: "M10 1.2l2.7 5.7 6.2.8-4.6 4.3 1.2 6.2L10 15.2l-5.5 3 1.2-6.2L1.1 7.7l6.2-.8Z",
    fill: color,
  },
];
const face = (mouth: string, more = ""): Art => [
  { d: disc, fill: "#f6c544" },
  { d: "M7 7.4v.6M13 7.4v.6" + more, stroke: "#4a3500", width: 2 },
  { d: mouth, stroke: "#4a3500", width: 1.7 },
];
/** Digits as strokes, so they need no font. */
const digits = [
  "M8.4 7.2 10.4 5.6V14.4",
  "M7.4 7.6c.4-2.8 5.2-2.8 5.2 0 0 2.2-4.4 3.8-5.2 6.8h5.4",
  "M7.4 5.8h5L9.8 9c4 0 3.8 5.4.2 5.4-1.4 0-2.4-.6-2.8-1.6",
  "M11.4 14.4V5.6L7 11.8h6",
  "M12.6 5.6H8.2l-.6 4c4-1.4 5.4.4 5.2 2.2-.2 3-4.4 3.400-5.400 1.200",
];
const priority = ["#c4314b", "#d06500", "#8a7400", "#2468c9", "#5c6b67"];
export const art: Record<SymbolId, Art> = {
  ...(Object.fromEntries(
    symbols.priority.map((id, i) => [id, on(priority[i], digits[i])]),
  ) as Record<(typeof symbols.priority)[number], Art>),
  "flag-red": flag(hues.red),
  "flag-orange": flag(hues.orange),
  "flag-green": flag(hues.green),
  "flag-blue": flag(hues.blue),
  "flag-purple": flag(hues.purple),
  "star-yellow": star(hues.yellow),
  "star-red": star(hues.red),
  "star-green": star(hues.green),
  "star-blue": star(hues.blue),
  "star-purple": star(hues.purple),
  happy: face("M6 11.500c1.500 3.800 6.500 3.800 8 0"),
  calm: face("M6.500 12.800h7"),
  sad: face("M6.500 14c1.200-2.800 5.800-2.800 7 0"),
  angry: face(
    "M6.500 14c1.200-2.400 5.800-2.400 7 0",
    "M5.500 5l3 1.300M14.500 5l-3 1.300",
  ),
  surprised: face(
    "M10 11a1.700 1.900 0 1 1 0 3.800a1.700 1.900 0 1 1 0-3.800Z",
  ),
  idea: on(
    hues.yellow,
    "M8 13.400C5 11 6.400 5.600 10 5.600s5 5.400 2 7.800ZM8.600 16h2.800",
  ),
  question: on(
    hues.blue,
    "M7.400 8c0-3.600 5.400-3.200 5.200 0-.1 1.900-2.600 1.900-2.600 3.800M10 14.700v.2",
  ),
  warning: on(hues.orange, "M10 5.200v6M10 14.500v.2"),
  yes: on(hues.green, "M6 10.400l2.800 2.800L14 7.400"),
  no: on(hues.red, "M7 7l6 6M13 7l-6 6"),
  plus: on(hues.green, "M10 6v8M6 10h8"),
  minus: on(hues.red, "M6 10h8"),
  info: on(hues.blue, "M10 9.200v5M10 5.800v.2"),
  lock: on(
    "#5c6b67",
    "M6.500 9.500h7v5h-7ZM8 9.200V7.500c0-2.600 4-2.600 4 0v1.700",
  ),
  clock: on("#5c6b67", "M10 5.500V10l3 2"),
  goal: on(
    hues.red,
    "M10 5.500a4.500 4.500 0 1 1 0 9a4.500 4.500 0 1 1 0-9ZM10 9.900v.2",
  ),
  money: on(
    hues.green,
    "M12.700 7.200c-1.400-1.600-5.200-1.200-5 .9.200 2.400 5 1.300 5 3.900 0 2.100-3.900 2.400-5.300.700M10 4.600v10.800",
  ),
  people: on(
    hues.purple,
    "M10 5.200a2.200 2.200 0 1 1 0 4.400a2.200 2.200 0 1 1 0-4.400ZM5.800 14.800c.6-4 7.800-4 8.400 0",
  ),
  bug: on(
    "#8c2f39",
    "M10 6.500c4 0 4 8 0 8s-4-8 0-8ZM10 7v7M4.800 8.500l2 1M4.800 13l2-1M15.200 8.500l-2 1M15.200 13l-2-1",
  ),
  "arrow-up": on(hues.green, "M10 14.500v-9M6.500 9 10 5.500 13.500 9"),
  "arrow-down": on(hues.red, "M10 5.500v9M6.500 11l3.500 3.500 3.500-3.500"),
};
/** What a topic holds besides words is shown by small signs. */
export const signs = {
  note: "M4 3h12v14H4ZM7 7h6M7 10h6M7 13h3",
  link: "M8 12l4-4M7 9.500 5 11.500a2.800 2.800 0 0 0 4 4l2-2M13 10.500l2-2a2.800 2.800 0 0 0-4-4l-2 2",
  record: "M4 4h12v12H4ZM7 10l2 2 4-4",
};
