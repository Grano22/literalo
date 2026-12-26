export type Group =
  "Shapes" | "Capitals" | "Small letters" | "Digits" | "Signs";
export type Figure = {
  /** Unique, because a letter and a digit may look the same. */
  id: string;
  name: string;
  group: Group | "More shapes";
  /** The clean figure in a box of 100 by 100. */
  d: string;
  /** Width divided by height, when it is inserted without a drawing. */
  aspect: number;
  /** Other ways people draw it. */
  also: string[];
  /** Points somewhere, so it is recognized at any angle. */
  turns?: boolean;
  /** Draws figures whose corners must not stretch with their size. */
  build?: (width: number, height: number) => string;
};
const oval =
  "M50 0 C77.6 0 100 22.4 100 50 C100 77.6 77.6 100 50 100 C22.4 100 0 77.6 0 50 C0 22.4 22.4 0 50 0 Z";
const star = [...Array(10).keys()]
  .map((i) => {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const radius = i % 2 ? 21 : 52;
    const at = (value: number) => Math.round(value * 10) / 10;
    return `${at(50 + radius * Math.cos(angle))} ${at(52 + radius * Math.sin(angle))}`;
  })
  .join(" L");

type Row = [name: string, d: string, aspect?: number, also?: string[]];
const rows: Record<Group, Row[]> = {
  Shapes: [
    ["Line", "M0 50 L100 50", 4],
    ["Arrow", "M0 50 L100 50 M76 32 L100 50 L76 68", 1],
    [
      "Two-way arrow",
      "M0 50 L100 50 M76 32 L100 50 L76 68 M24 32 L0 50 L24 68",
      1,
    ],
    ["Rectangle", "M0 0 L100 0 L100 100 L0 100 Z", 1.5],
    ["Ellipse", oval, 1.4],
    ["Triangle", "M50 0 L100 100 L0 100 Z", 1.1],
    ["Diamond", "M50 0 L100 50 L50 100 L0 50 Z", 1.2],
    ["Hexagon", "M25 0 L75 0 L100 50 L75 100 L25 100 L0 50 Z", 1.15],
    ["Star", `M${star} Z`, 1.05, ["M20 100 L50 0 L80 100 L2 38 L98 38 Z"]],
    ["Heart", "M50 100 C-52 36 14 -34 50 20 C86 -34 152 36 50 100 Z", 1.1],
    [
      "Cloud",
      "M22 100 C-7 100 -7 56 17 52 C10 12 52 -14 64 20 C88 8 104 38 88 54 C108 64 102 100 78 100 Z",
      1.5,
    ],
    [
      "Cylinder",
      "M0 14 C0 -4.6 100 -4.6 100 14 L100 86 C100 104.6 0 104.6 0 86 Z M100 14 C100 32.6 0 32.6 0 14",
      0.8,
    ],
    ["Speech bubble", "M0 0 L100 0 L100 74 L46 74 L20 100 L20 74 L0 74 Z", 1.4],
  ],
  Capitals: [
    ["A", "M0 100 L50 0 L100 100 M18 64 L82 64", 0.8],
    [
      "B",
      "M0 0 L0 100 M0 0 L50 0 C100 0 100 48 50 48 L0 48 M50 48 C116 48 116 100 50 100 L0 100",
      0.6,
    ],
    ["C", "M96 18 C76 -8 0 -12 0 50 C0 112 76 108 96 82", 0.8],
    ["D", "M0 0 L0 100 M0 0 L40 0 C120 0 120 100 40 100 L0 100", 0.75],
    ["E", "M96 0 L0 0 L0 100 L100 100 M0 50 L76 50", 0.6],
    ["F", "M100 0 L0 0 L0 100 M0 48 L76 48", 0.6],
    ["G", "M96 18 C76 -8 0 -12 0 50 C0 112 98 112 98 68 L98 54 L56 54", 0.8],
    ["H", "M0 0 L0 100 M100 0 L100 100 M0 50 L100 50", 0.75],
    ["I", "M0 0 L100 0 M50 0 L50 100 M0 100 L100 100", 0.45],
    ["J", "M100 0 L100 68 C100 110 0 110 0 72", 0.55],
    ["K", "M0 0 L0 100 M95 0 L0 58 M32 40 L100 100", 0.7],
    ["L", "M0 0 L0 100 L100 100", 0.6],
    ["M", "M0 100 L0 0 L50 60 L100 0 L100 100", 0.95],
    ["N", "M0 100 L0 0 L100 100 L100 0", 0.8],
    ["O", oval, 0.9],
    ["P", "M0 100 L0 0 L50 0 C116 0 116 55 50 55 L0 55", 0.6],
    ["Q", oval.replaceAll("100", "94") + " M62 66 L100 100", 0.9],
    ["R", "M0 100 L0 0 L50 0 C114 0 114 52 50 52 L0 52 M46 52 L100 100", 0.65],
    [
      "S",
      "M94 16 C78 -8 4 -8 4 26 C4 56 98 44 98 74 C98 108 14 108 2 82",
      0.65,
    ],
    ["T", "M0 0 L100 0 M50 0 L50 100", 0.8],
    ["U", "M0 0 L0 62 C0 113 100 113 100 62 L100 0", 0.75],
    ["V", "M0 0 L50 100 L100 0", 0.8],
    ["W", "M0 0 L25 100 L50 30 L75 100 L100 0", 1.2],
    ["X", "M0 0 L100 100 M100 0 L0 100", 0.8],
    ["Y", "M0 0 L50 48 L100 0 M50 48 L50 100", 0.8],
    ["Z", "M0 0 L100 0 L0 100 L100 100", 0.75],
  ],
  "Small letters": [
    ["a", "M96 24 C70 -8 0 -6 0 52 C0 108 80 106 96 72 M96 2 L96 100", 0.85],
    ["b", "M0 0 L0 100 M0 62 C10 34 100 30 100 68 C100 110 10 104 0 78", 0.55],
    ["c", "M96 18 C76 -8 0 -12 0 50 C0 112 76 108 96 82", 0.85],
    [
      "d",
      "M100 0 L100 100 M100 62 C90 34 0 30 0 68 C0 110 90 104 100 78",
      0.55,
    ],
    ["e", "M2 50 L98 50 C98 -14 0 -16 0 50 C0 114 80 108 96 80", 0.9],
    ["f", "M96 6 C60 -10 42 6 42 30 L42 100 M0 38 L84 38", 0.5],
    [
      "g",
      "M94 14 C62 -14 0 -6 0 32 C0 72 76 70 94 42 M94 2 L94 72 C94 110 20 106 4 90",
      0.6,
    ],
    ["h", "M0 0 L0 100 M0 62 C20 30 100 28 100 62 L100 100", 0.55],
    ["i", "M50 34 L50 100 M50 0 L50 6", 0.12],
    ["j", "M90 30 L90 84 C90 106 20 104 0 92 M90 0 L90 6", 0.35],
    ["k", "M0 0 L0 100 M88 38 L0 72 M34 58 L96 100", 0.55],
    ["l", "M0 0 L0 80 C0 100 50 104 90 96", 0.25],
    [
      "m",
      "M0 0 L0 100 M0 30 C8 -10 50 -10 50 30 L50 100 M50 30 C58 -10 100 -10 100 30 L100 100",
      1.4,
    ],
    ["n", "M0 0 L0 100 M0 36 C16 -10 100 -16 100 36 L100 100", 0.85],
    ["o", oval, 1],
    ["p", "M0 0 L0 100 M0 20 C10 -8 100 -12 100 32 C100 76 10 70 0 48", 0.55],
    ["q", "M100 0 L100 100 M100 20 C90 -8 0 -12 0 32 C0 76 90 70 100 48", 0.55],
    ["r", "M0 0 L0 100 M0 40 C10 8 50 -8 100 6", 0.6],
    ["s", "M94 16 C78 -8 4 -8 4 26 C4 56 98 44 98 74 C98 108 14 108 2 82", 0.8],
    ["t", "M45 0 L45 78 C45 104 80 102 100 92 M0 30 L92 30", 0.6],
    ["u", "M0 0 L0 60 C0 112 84 108 100 62 M100 0 L100 100", 0.9],
    ["v", "M0 0 L50 100 L100 0", 0.95],
    ["w", "M0 0 L25 100 L50 30 L75 100 L100 0", 1.4],
    ["x", "M0 0 L100 100 M100 0 L0 100", 0.95],
    ["y", "M0 0 L52 60 M100 0 L22 100", 0.7],
    ["z", "M0 0 L100 0 L0 100 L100 100", 0.9],
  ],
  Digits: [
    ["0", oval, 0.6],
    ["1", "M0 26 L90 0 L90 100", 0.35],
    ["2", "M2 26 C6 -12 98 -12 94 28 C92 52 20 78 0 100 L100 100", 0.65],
    [
      "3",
      "M5 12 C30 -12 94 -4 92 26 C90 46 62 48 40 48 C66 48 102 52 100 74 C96 112 20 106 0 86",
      0.6,
    ],
    [
      "4",
      "M72 100 L72 0 L0 68 L100 68",
      0.7,
      ["M10 0 L0 55 L100 55 M72 0 L72 100"],
    ],
    ["5", "M92 0 L14 0 L8 44 C40 26 100 34 100 68 C98 110 20 108 0 86", 0.65],
    ["6", "M82 0 C40 10 0 40 0 70 C0 110 100 110 98 68 C96 34 20 34 2 64", 0.6],
    ["7", "M0 0 L100 0 L35 100", 0.6, ["M0 0 L100 0 L35 100 M20 50 L88 50"]],
    [
      "8",
      "M50 48 C-6 44 0 0 50 0 C100 0 106 44 50 48 C-16 52 -14 100 50 100 C114 100 116 52 50 48 Z",
      0.6,
    ],
    [
      "9",
      "M98 34 C92 66 2 68 2 32 C2 -10 100 -12 98 34 C98 62 80 90 40 100",
      0.6,
    ],
  ],
  Signs: [
    ["Check mark", "M0 55 L35 100 L100 0", 1.1],
    ["Cross", "M0 0 L100 100 M100 0 L0 100", 1],
    ["Plus", "M50 0 L50 100 M0 50 L100 50", 1],
    [
      "Question mark",
      "M4 24 C6 -10 98 -10 96 26 C94 48 50 44 50 74 M50 94 L50 100",
      0.55,
    ],
    ["Exclamation mark", "M50 0 L50 68 M50 94 L50 100", 0.12],
    [
      "Number sign",
      "M34 0 L22 100 M78 0 L66 100 M4 32 L100 32 M0 68 L96 68",
      0.9,
    ],
    ["Asterisk", "M50 0 L50 100 M4 24 L96 76 M96 24 L4 76", 0.95],
    ["Lightning", "M62 0 L0 58 L46 58 L34 100 L100 40 L54 40 Z", 0.65],
    [
      "Infinity",
      "M50 50 C30 -14 0 -8 0 50 C0 108 30 114 50 50 C70 -14 100 -8 100 50 C100 108 70 114 50 50 Z",
      2.2,
    ],
  ],
};
export const groups = Object.keys(rows) as Group[];
export const figures: Figure[] = groups.flatMap((group) =>
  rows[group].map(([name, d, aspect = 1, also = []]) => ({
    id: group + "/" + name,
    name,
    group,
    d,
    aspect,
    also,
    turns: name.toLowerCase().endsWith("arrow"),
  })),
);

const rounded = (most: number) => (width: number, height: number) => {
  const r = Math.min(most, width / 2, height / 2);
  const [w, h] = [width, height];
  return `M${r} 0 L${w - r} 0 Q${w} 0 ${w} ${r} L${w} ${h - r} Q${w} ${h} ${w - r} ${h} L${r} ${h} Q0 ${h} 0 ${h - r} L0 ${r} Q0 0 ${r} 0 Z`;
};
/** Figures to choose. Nobody can draw their difference to others by hand. */
export const more: Figure[] = (
  [
    ["Rounded rectangle", "M0 0 L100 0 L100 100 L0 100 Z", 1.5, rounded(16)],
    ["Pill", "M0 0 L100 0 L100 100 L0 100 Z", 2.4, rounded(1e6)],
    ["Parallelogram", "M22 0 L100 0 L78 100 L0 100 Z", 1.6],
    ["Trapezoid", "M20 0 L80 0 L100 100 L0 100 Z", 1.5],
    [
      "Document",
      "M0 0 L100 0 L100 88 C74 68 50 74 40 88 C28 104 12 102 0 92 Z",
      1.3,
    ],
    [
      "Person",
      "M50 0 C66 0 74 11 74 23 C74 35 66 46 50 46 C34 46 26 35 26 23 C26 11 34 0 50 0 Z M0 100 C0 66 20 54 50 54 C80 54 100 66 100 100 Z",
      0.8,
    ],
  ] as [string, string, number, Figure["build"]?][]
).map(([name, d, aspect, build]) => ({
  id: "More shapes/" + name,
  name,
  group: "More shapes",
  d,
  aspect,
  also: [],
  build,
}));
const known = new Map([...figures, ...more].map((x) => [x.id, x]));
export const figureOf = (id?: string) => known.get(id ?? "");
