import { expect, test } from "bun:test";
import { figures, groups } from "../features/workspace/web/drawing/figures.ts";
import {
  boxOf,
  cluster,
  corrected,
  fromSvg,
  toSvg,
} from "../features/workspace/web/drawing/drawing.ts";
import {
  boundsOf,
  fit,
  flatten,
} from "../features/workspace/web/drawing/path.ts";
import {
  limit,
  recognize,
} from "../features/workspace/web/drawing/recognize.ts";

/** The same numbers in every run. */
function random(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
/** Draws a figure as an unsteady hand would. */
function sketch(d, aspect, next, tilt = 0.12) {
  const between = (a, b) => a + (b - a) * next();
  const height = between(80, 240);
  const width = height * aspect * between(0.8, 1.25);
  const angle = between(-tilt, tilt);
  const wave = [between(0.01, 0.035), between(1, 3), between(0, 6)];
  const strokes = flatten(fit(d, { x: 0, y: 0, width, height }));
  return strokes.map((stroke) => {
    const [dx, dy] = [between(-3, 3), between(-3, 3)];
    const dense = stroke.flatMap((p, i) => {
      if (!i) return [p];
      const a = stroke[i - 1];
      const steps = Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / 8) || 1;
      return Array.from({ length: steps }, (_, n) => ({
        x: a.x + ((p.x - a.x) * (n + 1)) / steps,
        y: a.y + ((p.y - a.y) * (n + 1)) / steps,
      }));
    });
    const points = dense.map(({ x, y }, i) => {
      const off =
        wave[0] * height * Math.sin((i / dense.length) * 6 * wave[1] + wave[2]);
      const [px, py] = [
        x + dx + off + between(-1, 1),
        y + dy - off + between(-1, 1),
      ];
      return {
        x: 300 + px * Math.cos(angle) - py * Math.sin(angle),
        y: 300 + px * Math.sin(angle) + py * Math.cos(angle),
      };
    });
    return next() < 0.3 ? points.reverse() : points;
  });
}
const ids = (group) =>
  new Set(figures.filter((x) => x.group === group).map((x) => x.id));

for (const group of groups)
  test("unsteady drawings become the right figure: " + group, () => {
    const next = random(7);
    const enabled = ids(group);
    let [right, corrected, total] = [0, 0, 0];
    const wrong = {};
    for (const figure of figures.filter((x) => x.group === group))
      for (let i = 0; i < 25; i++) {
        const tilt = figure.turns || figure.name === "Line" ? 3.1 : 0.12;
        const [best] = recognize(
          sketch(figure.d, figure.aspect, next, tilt),
          enabled,
        );
        total++;
        if (best.figure === figure) right++;
        else
          wrong[figure.name + ">" + best.figure.name] =
            (wrong[figure.name + ">" + best.figure.name] ?? 0) + 1;
        if (best.distance < limit) corrected++;
      }
    if (process.env.REPORT)
      console.log(group, right / total, corrected / total, wrong);
    expect(right / total).toBeGreaterThan(0.95);
    expect(corrected / total).toBeGreaterThan(0.95);
  });
test("scribbles stay as they were drawn", () => {
  const next = random(3);
  const enabled = ids("Shapes");
  let changed = 0;
  for (let i = 0; i < 60; i++) {
    let [x, y] = [300, 300];
    const stroke = Array.from({ length: 90 }, () => {
      x += (next() - 0.5) * 90;
      y += (next() - 0.5) * 90;
      return { x, y };
    });
    if ((recognize([stroke], enabled)[0]?.distance ?? 1) < limit) changed++;
  }
  if (process.env.REPORT) console.log("scribbles changed", changed);
  expect(changed).toBeLessThan(4);
});
test("only enabled figures are suggested", () => {
  const circle = figures.find((x) => x.id === "Shapes/Ellipse");
  const strokes = flatten(fit(circle.d, { x: 0, y: 0, width: 90, height: 90 }));
  expect(recognize(strokes, new Set())).toEqual([]);
  expect(recognize(strokes, ids("Digits"))[0].figure.name).toBe("0");
});

test("letters of a word are corrected one by one", () => {
  const stroke = (...points) => ({
    points: points.map(([x, y]) => ({ x, y })),
  });
  const word = [
    stroke([0, 0], [0, 100]),
    stroke([60, 0], [60, 100]),
    stroke([0, 50], [60, 50]),
    stroke([100, 30], [100, 100]),
    stroke([100, 2], [100, 6]),
  ];
  expect(
    cluster(word)
      .map((group) => group.length)
      .sort(),
  ).toEqual([2, 3]);
});
test("a corrected figure takes the place of the drawing", () => {
  const next = random(5);
  for (const figure of figures) {
    if (figure.turns || figure.name === "Line") continue;
    const strokes = sketch(figure.d, figure.aspect, next, 0);
    const [drawn, clean] = [
      boundsOf(strokes.flat()),
      boundsOf(flatten(corrected({ figure, distance: 0 }, strokes)).flat()),
    ];
    expect(Math.abs(drawn.height - clean.height)).toBeLessThan(
      drawn.height * 0.08 + 1,
    );
    expect(Math.abs(drawn.x - clean.x)).toBeLessThan(drawn.height * 0.08 + 1);
  }
});
test("an arrow keeps its direction and becomes straight", () => {
  const arrow = figures.find((x) => x.id === "Shapes/Arrow");
  const point = (x, y) => ({ x, y });
  const strokes = [
    [point(300, 100), point(200, 102), point(100, 106)],
    [point(130, 85), point(100, 106), point(132, 125)],
  ];
  const [best] = recognize(strokes, ids("Shapes"));
  expect(best.figure).toBe(arrow);
  const [shaft] = flatten(corrected(best, strokes));
  expect(shaft[0].x).toBeGreaterThan(290);
  expect(shaft[1].x).toBeLessThan(110);
  expect(shaft[0].y).toBeCloseTo(shaft[1].y, 0);
});
test("an illustration is a plain SVG that can be opened again", () => {
  const shapes = [
    { id: 1, d: "M0 0 L10 10 Z", color: "#17302a", width: 6, fill: 0.2 },
    {
      id: 2,
      text: '</metadata><script>alert("&lt;")</script>',
      x: 5,
      y: 40,
      size: 20,
      color: "#17302a",
    },
  ];
  const svg = toSvg(shapes, "</title><script>");
  expect(svg).not.toContain("<script");
  expect(fromSvg(svg)).toEqual(shapes);
  expect(boxOf(shapes[0])).toEqual({ x: 0, y: 0, width: 10, height: 10 });
  expect(fromSvg("<svg/>")).toBeUndefined();
  const odd = svg.replace("M0 0 L10 10 Z&quot;", "url(#x)&quot;");
  expect(odd).not.toBe(svg);
  expect(fromSvg(odd)).toBeUndefined();
});
