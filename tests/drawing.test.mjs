import { expect, test } from "bun:test";
import { figures, groups } from "../features/workspace/web/drawing/figures.ts";
import {
  asDrawn,
  asFigure,
  cluster,
  drawn,
  strokesOf,
} from "../features/workspace/web/drawing/correct.ts";
import { around, formatOf } from "../features/workspace/web/drawing/formats.ts";
import { resolve } from "../features/workspace/web/drawing/pieces.ts";
import { fromSvg, toSvg } from "../features/workspace/web/drawing/svg.ts";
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
const style = { id: 1, z: 1, color: "#17302a", stroke: 3, size: 20 };
const near = (a, b, by) => expect(Math.abs(a - b)).toBeLessThan(by);
const figure = (id) => figures.find((x) => x.id === id);

test("a zigzag has no shaft, so it is no arrow", () => {
  const stroke = [...Array(9).keys()].map((i) => ({
    x: 900 + i * 14,
    y: i % 2 ? 90 : 130,
  }));
  const [best] = recognize([stroke], ids("Shapes"));
  expect(best.distance).toBeGreaterThan(limit);
});
test("a corrected figure takes the place of the drawing and back", () => {
  const next = random(5);
  for (const figure of figures) {
    if (figure.turns || figure.name === "Line") continue;
    const strokes = sketch(figure.d, figure.aspect, next, 0);
    const piece = drawn(strokes, style);
    const clean = asFigure(piece, { figure });
    expect(clean.figure).toBe(figure.id);
    near(clean.height, piece.height, piece.height * 0.08 + 1);
    near(clean.x, piece.x, piece.height * 0.08 + 1);
    // The drawing follows wherever the figure went.
    const back = asDrawn({ ...clean, x: clean.x + 500 });
    expect(back.figure).toBeUndefined();
    const [a, b] = [boundsOf(strokesOf(back).flat()), boundsOf(strokes.flat())];
    near(a.x, b.x + 500, b.height * 0.08 + 2);
    near(a.width, b.width, b.height * 0.16 + 2);
  }
});
test("an arrow becomes a level link and its drawing comes back", () => {
  const point = (x, y) => ({ x, y });
  const strokes = [
    [point(300, 100), point(200, 102), point(100, 104)],
    [point(130, 85), point(100, 104), point(132, 125)],
  ];
  const [best] = recognize(strokes, ids("Shapes"));
  expect(best.figure).toBe(figure("Shapes/Arrow"));
  const link = asFigure(drawn(strokes, style), best);
  expect(link.type).toBe("link");
  expect(link.heads).toEqual([false, true]);
  near(link.from.x, 300, 12);
  near(link.to.x, 100, 12);
  expect(link.from.y).toBeCloseTo(link.to.y, 5);
  // Turned upright, the drawing turns too.
  const ends = [point(0, 0), point(0, 400)];
  const back = asDrawn(link, ends);
  expect(back.type).toBe("shape");
  near(back.height, 400, 8);
  expect(back.width).toBeGreaterThan(50);
  const again = asFigure(back, { figure: figure("Shapes/Triangle") });
  expect(again.figure).toBe("Shapes/Triangle");
});

const save = (board, title = "x") =>
  toSvg(board, title, (id) => {
    const find = (id) => board.pieces.find((x) => x.id === id);
    return resolve(find(id), find);
  });
test("an illustration is a plain SVG that can be opened again", () => {
  const box = { x: 10, y: 20, width: 200, height: 90 };
  const line = { color: "#17302a", stroke: 3 };
  const pieces = [
    { type: "frame", id: 9, z: -1, ...box, text: "<Frame>" },
    {
      ...{ type: "shape", id: 1, z: 1, ...box, ...line, size: 20 },
      ...{ figure: "Shapes/Diamond", fill: "#bfe0ff", angle: 30 },
      text: '</metadata><script>alert("&lt;")</script>',
    },
    { type: "note", id: 2, z: 2, ...box, x: 500, fill: "#fff1a1", text: "A b" },
    {
      ...{ type: "link", id: 3, z: 3, ...line, dash: "dashed" },
      from: { x: 0, y: 0, piece: 1 },
      to: { x: 0, y: 0, piece: 2, side: 3 },
      ...{ route: "elbow", heads: [false, true], text: "sends" },
    },
    {
      type: "text",
      id: 4,
      z: 4,
      ...box,
      y: 300,
      text: "a\nb",
      size: 20,
      color: "#17302a",
    },
  ];
  const svg = save({ pieces }, "</title><script>");
  expect(svg).not.toContain("<script");
  expect(svg).not.toContain("NaN");
  expect(fromSvg(svg)).toEqual({ pieces, format: undefined });
  expect(fromSvg("<svg/>")).toBeUndefined();
  const odd = svg.replace("#bfe0ff&quot;", "url(#x)&quot;");
  expect(odd).not.toBe(svg);
  expect(fromSvg(odd)).toBeUndefined();
  // The picture has the size of the format, however large the drawing is.
  const format = formatOf("Logo");
  const region = around(format, { x: 100, y: 0, width: 4320, height: 100 });
  expect(region).toEqual({ x: -140, y: -1150, scale: 4 });
  const logo = save({ pieces, format, region });
  expect(logo).toContain('viewBox="-140 -1150 4800 2400" width="1200"');
  expect(fromSvg(logo)).toMatchObject({ format, region });
});
test("illustrations of the first designer open", () => {
  const kept = [
    {
      ...{ id: 1, d: "M10 10 L110 10 L110 60 L10 60 Z", color: "#1f5fbf" },
      ...{ width: 6, fill: 0.2, figure: "Shapes/Rectangle" },
    },
    { id: 2, text: "Orders", x: 5, y: 40, size: 20, color: "#17302a" },
    { id: 3, d: "M0 0 L90 0", color: "#17302a", width: 6, fill: 0 },
  ];
  const json = JSON.stringify(kept).replaceAll('"', "&quot;");
  const svg = `<svg><metadata id="literalo-drawing">${json}</metadata></svg>`;
  const { pieces } = fromSvg(svg);
  expect(pieces.map((x) => x.type)).toEqual(["shape", "text", "shape"]);
  expect(pieces[0]).toMatchObject({
    ...{ x: 10, y: 10, width: 100, height: 50, fill: "#d2dff2" },
    figure: "Shapes/Rectangle",
  });
  expect(pieces[1].y).toBe(20);
  expect(fromSvg(save({ pieces })).pieces).toEqual(pieces);
});
