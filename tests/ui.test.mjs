import { expect, test } from "bun:test";
import { board, geometryOf } from "../features/workspace/web/drawing/pieces.ts";
import { fromSvg, toSvg } from "../features/workspace/web/drawing/svg.ts";
import { components, markupOf } from "../features/workspace/web/drawing/ui.ts";

const all = Object.entries(components);
const box = { width: 300, height: 100 };
/** Every opened element is closed again, as XML demands. */
const balanced = (markup) => {
  const open = [];
  for (const [, end, name, alone] of markup.matchAll(
    /<(\/?)([\w]+)[^>]*?(\/?)>/g,
  ))
    if (end) expect(open.pop()).toBe(name);
    else if (!alone) open.push(name);
  expect(open).toEqual([]);
};
test("every component is valid with any words, also without", () => {
  const evil = '</div><script>alert(1)</script>&"\u0000|-1e9%';
  for (const [component] of all)
    for (const text of [
      undefined,
      "",
      "\n\n\n",
      evil,
      `* ${evil}\n---\n${evil}`,
    ]) {
      const markup = markupOf({ component, text, ...box });
      balanced(markup);
      expect(markup).not.toMatch(/<script|\u0000|NaN|undefined/);
    }
});
test("lines select parts and set amounts", () => {
  const view = (component, text) => markupOf({ component, text, ...box });
  expect(view("tabs", "One\n* Two")).toContain('<div class="tab on">Two</div>');
  expect(view("progress", "Load\n70 %")).toContain("width:70%");
  expect(view("progress", "Load\n900%")).toContain("width:100%");
  expect(view("chart", "Sales\nMay 5\nJune 10")).toContain("height:50%");
  expect(markupOf({ component: "gone", ...box })).toContain("gone");
});
test("a component is saved with its picture and opens again", () => {
  const pieces = board.parse([
    {
      type: "ui",
      id: 1,
      z: 1,
      x: 0,
      y: 0,
      ...box,
      component: "card",
      dark: true,
    },
  ]);
  const svg = toSvg({ pieces }, "Card", () => geometryOf(pieces[0]));
  expect(svg).toContain('<foreignObject width="300" height="100">');
  expect(fromSvg(svg).pieces).toEqual(pieces);
});
