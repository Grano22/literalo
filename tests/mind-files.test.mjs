import { expect, test } from "bun:test";
import { outlineOf } from "../packages/shared/mind.ts";
import {
  fromText,
  readMinds,
  toMarkdown,
  toText,
  toXmind,
} from "../features/workspace/web/drawing/mind/files.ts";

const outline = (brought) => outlineOf(brought.mind);
test("indented lines and lists become topics", () => {
  expect(outline(fromText("Shop\n\tMarket\n\t\tRivals\n\tMoney", "x"))).toBe(
    "- Shop\n  - Market\n    - Rivals\n  - Money",
  );
  // Several lines at the top get a center.
  expect(outline(fromText("- One\n  - Two\n- Three", "Plan"))).toBe(
    "- Plan\n  - One\n    - Two\n  - Three",
  );
  const text = `# Shop
Opens in May.

## Market
1. [Rivals](https://example.com)
   * [x] Read
   * [ ] Ask
     and note it
## Money
- [bad](javascript:alert(1))`;
  expect(outline(fromText(text, "x"))).toBe(`- Shop
  | Opens in May.
  - Market
    - Rivals <https://example.com/>
      - [x] Read
      - [ ] Ask
        | and note it
  - Money
    - [bad](javascript:alert(1))`);
  expect(fromText(" \n", "x")).toBeUndefined();
});
const mind = {
  structure: "cause",
  theme: "meadow",
  topics: [
    { id: 1, text: "Shop & <more>" },
    {
      id: 2,
      parent: 1,
      text: "Market",
      note: "Two\nlines",
      symbols: ["p1", "star-red", "idea"],
      labels: ["big deal"],
      remark: "Look",
      done: 50,
      href: "https://example.com/",
      structure: "tree",
    },
    { id: 3, parent: 2, text: "Rivals", folded: true },
    { id: 4, parent: 3, text: "One" },
    { id: 5, parent: 1, text: "Money" },
    { id: 6, parent: 1, text: "Both", sums: [2, 5] },
    { id: 7, text: "Loose", at: { x: 100, y: 200 } },
  ],
  areas: [{ id: 8, from: 2, to: 5, text: "First" }],
  relations: [{ id: 9, from: 4, to: 5, text: "costs" }],
};
test("xmind files keep the map on the way out and in", async () => {
  const file = new File([toXmind(mind)], "Shop.xmind");
  const [again, more] = await readMinds(file);
  expect(more).toBeUndefined();
  expect(again.lost).toBe(0);
  expect(again.mind).toEqual(
    (({ theme, ...rest }) => rest)({
      ...mind,
      areas: [{ ...mind.areas[0], id: 9 }],
      relations: [{ ...mind.relations[0], id: 8 }],
    }),
  );
});
test("xmind files of others may hold anything", async () => {
  const { zip } = await import("../features/workspace/web/drawing/mind/zip.ts");
  const file = (content) =>
    new File(
      [
        zip([
          {
            name: "content.json",
            bytes: new TextEncoder().encode(JSON.stringify(content)),
          },
        ]),
      ],
      "a.xmind",
    );
  const [brought] = await readMinds(
    file([
      {
        rootTopic: {
          title: 5,
          href: "javascript:alert(1)",
          markers: [
            { markerId: "month-may" },
            null,
            { markerId: "priority-7" },
          ],
          children: {
            attached: [null, { title: "A", labels: [1, "b"] }],
            detached: "x",
          },
          boundaries: [{ range: "(5,9)" }, { range: "master", title: "All" }],
        },
        relationships: [{ end1Id: "a", end2Id: "b" }],
      },
    ]),
  );
  expect(brought.mind.topics).toEqual([
    { id: 1, text: "", symbols: ["p5"] },
    { id: 2, parent: 1, text: "" },
    { id: 3, parent: 1, text: "A", labels: ["b"] },
  ]);
  expect(brought.mind.areas).toEqual([{ id: 4, from: 1, to: 1, text: "All" }]);
  // The address, the month, the empty marker and the relation.
  expect(brought.lost).toBe(4);
  expect(await readMinds(file([{}]))).toEqual([]);
});
test("maps are written for people and other programs", () => {
  expect(toMarkdown(mind)).toBe(`# Shop & <more>

## [Market](https://example.com/)

Two
lines

- Rivals
  - One

## Money

## Both

## Loose
`);
  expect(toText(mind.topics, [2])).toBe("Market\n\tRivals\n\t\tOne");
});
