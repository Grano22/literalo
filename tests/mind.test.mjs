import { flatten } from "../features/workspace/web/drawing/path.ts";
import { describe, expect, test } from "bun:test";
import {
  branchOf,
  mindFields,
  outlineOf,
  structures,
  treeOf,
} from "../packages/shared/mind.ts";
import { z } from "zod";
import {
  add,
  beside,
  between,
  dissolved,
  enclosed,
  found,
  indented,
  levels,
  moved,
  outdented,
  patch,
  related,
  removed,
  shiftedBy,
  summed,
  unfolded,
} from "../features/workspace/web/drawing/mind/change.ts";
import {
  layoutOf,
  settled,
  spotOf,
} from "../features/workspace/web/drawing/mind/layout.ts";

const schema = z.strictObject(mindFields(z.string()));
const words = (map, id) =>
  treeOf(map.topics)
    .kids(id)
    .map((x) => x.text)
    .join(" ");
/** A map from indented words. The IDs count from one. */
function mapOf(text, more = {}) {
  const above = [];
  const topics = text
    .trim()
    .split("\n")
    .map((row, i) => {
      const deep = row.search(/\S/) / 2;
      above[deep] = i + 1;
      const parent = deep ? above[deep - 1] : undefined;
      return { id: i + 1, ...(parent && { parent }), text: row.trim() };
    });
  return { structure: "balanced", theme: "meadow", topics, ...more };
}
const small = mapOf("Center\n  A\n    A1\n    A2\n    A3\n  B\n    B1\n  C");
const valid = (map) => expect(schema.safeParse(map).error).toBeUndefined();

describe("changes", () => {
  test("add topics where they were asked for", () => {
    const child = add(small, { parent: 2 }, { text: "A4" });
    expect(words(child.map, 2)).toBe("A1 A2 A3 A4");
    const after = beside(small, 3, { text: "new" });
    expect(words(after.map, 2)).toBe("A1 new A2 A3");
    const before = beside(small, 3, { text: "new" }, true);
    expect(words(before.map, 2)).toBe("new A1 A2 A3");
    // The center has no siblings, so it gets a child.
    expect(words(beside(small, 1, { text: "D" }).map, 1)).toBe("A B C D");
    const inner = between(small, 2, { text: "P" });
    expect(words(inner.map, 1)).toBe("P B C");
    expect(words(inner.map, inner.id)).toBe("A");
    expect(words(inner.map, 2)).toBe("A1 A2 A3");
    for (const x of [child, after, before, inner]) valid(x.map);
    // Nothing changed the map before.
    expect(words(small, 2)).toBe("A1 A2 A3");
  });
  test("move topics with everything below them", () => {
    const deep = moved(small, [2], { parent: 6 });
    expect(words(deep, 1)).toBe("B C");
    expect(words(deep, 6)).toBe("B1 A");
    expect(words(deep, 2)).toBe("A1 A2 A3");
    valid(deep);
    expect(words(moved(small, [8], { parent: 1, index: 0 }), 1)).toBe("C A B");
    expect(words(moved(small, [3], { parent: 2, index: 3 }), 2)).toBe(
      "A2 A3 A1",
    );
    // A topic cannot hang below itself, and the center stays.
    expect(moved(small, [2], { parent: 3 })).toBe(small);
    expect(moved(small, [1], { parent: 3 })).toBe(small);
    const loose = moved(small, [2], { at: { x: 5, y: 5 } });
    expect(treeOf(loose.topics).loose.map((x) => x.text)).toEqual(["A"]);
    valid(loose);
    expect(words(moved(loose, [2], { parent: 1 }), 1)).toBe("B C A");
    expect(treeOf(moved(loose, [2], { parent: 1 }).topics).get(2).at).toBe(
      undefined,
    );
  });
  test("order, levels and removal", () => {
    expect(words(shiftedBy(small, 3, 1), 2)).toBe("A2 A1 A3");
    expect(words(shiftedBy(small, 5, -1), 2)).toBe("A1 A3 A2");
    expect(shiftedBy(small, 3, -1)).toBe(small);
    expect(words(indented(small, 4), 3)).toBe("A2");
    expect(words(outdented(small, 4), 1)).toBe("A A2 B C");
    expect(words(dissolved(small, 2), 1)).toBe("A1 A2 A3 B C");
    expect(removed(small, [2]).topics).toHaveLength(4);
    expect(removed(small, [1])).toBe(small);
    const folded = levels(small, 1);
    expect(folded.topics.filter((x) => x.folded).map((x) => x.id)).toEqual([
      2, 6,
    ]);
    expect(unfolded(folded, 3).topics[1].folded).toBeUndefined();
    expect(levels(folded, Infinity).topics.some((x) => x.folded)).toBe(false);
  });
  test("areas, sums and relations follow their topics", () => {
    let map = enclosed(small, [3, 4]);
    map = summed(map, [3, 5], "Sum").map;
    map = related(map, 3, 7).map;
    expect(related(map, 3, 7).map).toBe(map);
    valid(map);
    const [area] = map.areas;
    expect([area.from, area.to]).toEqual([3, 4]);
    const less = removed(map, [3]);
    expect([less.areas[0].from, less.areas[0].to]).toEqual([4, 4]);
    expect(less.relations).toBeUndefined();
    expect(less.topics.find((x) => x.sums).sums).toEqual([4, 5]);
    valid(less);
    const none = removed(map, [3, 4, 5]);
    expect([none.areas, none.topics.some((x) => x.sums)]).toEqual([
      undefined,
      false,
    ]);
    // Topics of different parents have nothing around them.
    expect(enclosed(small, [3, 7])).toBe(small);
  });
  test("values can be set, removed and found", () => {
    const map = patch(small, [3, 4], { note: "Tax", labels: ["x"] });
    expect(found(map, "tax a2").map((x) => x.id)).toEqual([4]);
    const [, , cleared] = patch(map, [3], { note: "", labels: [] }).topics;
    expect(cleared).toEqual(small.topics[2]);
  });
});
test("wrong maps are refused with a reason", () => {
  const [center, a] = small.topics;
  for (const [topics, reason] of [
    [[a], /must come before/],
    [[center, a, a], /Two topics/],
    [[center, { ...a, parent: 9 }], /must come before/],
    [[], /./],
  ]) {
    const { error } = schema.safeParse({ ...small, topics });
    expect(error.issues[0].message).toMatch(reason);
  }
});

/** The same numbers every time. */
function chance(seed) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}
function wild(seed, count) {
  const next = chance(seed);
  const topics = [{ id: 1, text: "Center" }];
  for (let id = 2; id <= count; id++) {
    const parent = topics[Math.floor(next() * topics.length)].id;
    topics.push({
      id,
      parent,
      text: "word ".repeat(1 + next() * 9).trim(),
      ...(next() < 0.15 && { remark: "Look at this" }),
      ...(next() < 0.15 && { labels: ["one", "two"] }),
      ...(next() < 0.1 && { symbols: ["p1", "idea"] }),
      ...(next() < 0.1 && { done: 50, from: "2027-01-02" }),
      ...(next() < 0.12 && {
        structure: structures[Math.floor(next() * structures.length)],
      }),
    });
  }
  let map = { structure: "balanced", theme: "meadow", topics };
  map = enclosed(map, [2]);
  const kids = treeOf(topics).kids(1);
  map = summed(map, [kids[0].id, kids.at(-1).id], "Sum").map;
  return moved(map, [], { parent: 1 });
}
describe("layout", () => {
  for (const structure of structures)
    test(structure + " shows every topic, and none on another", () => {
      for (let seed = 1; seed < 25; seed++) {
        const map = { ...wild(seed, 40), structure };
        const { nodes, width, height } = layoutOf(map);
        expect(nodes.size).toBe(map.topics.length);
        const all = [...nodes.values()];
        for (const [i, a] of all.entries()) {
          expect(Math.min(a.x, a.y)).toBeGreaterThanOrEqual(0);
          expect(a.x + a.width).toBeLessThanOrEqual(width);
          expect(a.y + a.height).toBeLessThanOrEqual(height);
          for (const b of all.slice(i + 1)) {
            const over =
              Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 &&
              Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
            if (over)
              throw Error(
                `seed ${seed}: ${a.topic.id} is on ${b.topic.id}, below ${a.topic.parent} and ${b.topic.parent}`,
              );
          }
        }
      }
    });
  test("folded topics hide what is below, and a focus shows a part", () => {
    const folded = patch(small, [2], { folded: true });
    const { nodes } = layoutOf(folded);
    expect(nodes.size).toBe(5);
    const { fold } = nodes.get(2);
    expect(spotOf(layoutOf(folded), fold)).toEqual({
      type: "sign",
      id: 2,
      kind: "fold",
    });
    expect([...layoutOf({ ...small, focus: 2 }).nodes.keys()]).toEqual([
      2, 3, 4, 5,
    ]);
  });
  test("the center stays in place while a map grows", () => {
    const before = settled({ ...small, x: 10, y: 20, width: 1, height: 1 });
    const { map } = add(before, { parent: 2 }, { text: "A longer name" });
    const after = settled(map, before);
    const at = (map) => {
      const { center } = layoutOf(map);
      return [map.x + center.x, map.y + center.y].map(Math.round);
    };
    expect(at(after)).toEqual(at(before));
  });
  // Words may be touched by no line, whatever is nested in what.
  const crossings = (map) => {
    const { groups, nodes } = layoutOf(map);
    const found = [];
    for (const { x, y, marks, topic } of groups) {
      if (topic !== undefined) continue;
      for (const mark of marks) {
        if (mark.type !== "path" || mark.dash) continue;
        for (const stroke of flatten(mark.d))
          for (let i = 1; i < stroke.length; i++) {
            const [a, b] = [stroke[i - 1], stroke[i]];
            const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4) || 1;
            for (let k = 0; k <= steps; k++) {
              const px = x + (mark.x ?? 0) + a.x + ((b.x - a.x) * k) / steps;
              const py = y + (mark.y ?? 0) + a.y + ((b.y - a.y) * k) / steps;
              for (const [id, node] of nodes)
                if (
                  !node.style.fill &&
                  px > node.x + 3 &&
                  px < node.x + node.width - 3 &&
                  py > node.y + 3 &&
                  py < node.y + node.height - 3
                )
                  found.push(id);
            }
          }
      }
    }
    return [...new Set(found)];
  };
  test("no line runs through words, whatever is nested in what", () => {
    const wrong = [];
    for (const [whole, lined] of structures.flatMap((x) => [[x], [x, true]]))
      for (const level of [2, 5])
        for (const own of structures)
          for (const line of ["curve", "elbow", "straight", "taper"]) {
            const topics = [{ id: 1, text: "Center" }];
            const add = (parent, count, more) => {
              for (let i = 0; i < count; i++)
                topics.push({
                  ...{ id: topics.length + 1, parent, text: "New topic" },
                  ...more?.(i),
                });
            };
            add(1, 4);
            for (const main of [2, 3, 4, 5]) add(main, 3);
            for (const small of [6, 9, 12, 15]) add(small, 3);
            const at = level === 2 ? [2, 3, 4, 5] : [6, 9, 12, 15];
            const map = {
              ...{ structure: whole, theme: "meadow", line, lined },
              topics: topics.map((x) =>
                at.includes(x.id) ? { ...x, structure: own } : x,
              ),
            };
            const found = crossings(map);
            if (found.length)
              wrong.push([whole, own, level, line, found.length].join(" "));
          }
    expect(wrong).toEqual([]);
  });
  test("a line ends before words and goes on behind them", () => {
    const rows = "Center\n  Main\n    One\n      Two";
    const map = mapOf(rows, { structure: "right", line: "straight" });
    const ends = (map) => {
      const { groups, nodes } = layoutOf(map);
      const box = nodes.get(3);
      const xs = groups
        .filter((x) => x.topic === undefined)
        .flatMap(({ x, marks }) =>
          marks.flatMap(({ d }) =>
            flatten(d).flatMap((line) => line.map((point) => x + point.x)),
          ),
        );
      const left = box.x + box.content.words.x;
      const words = [left, left + box.content.words.width];
      return xs.filter((x) => x > words[0] && x < words[1]);
    };
    expect(ends(map)).toEqual([]);
    const style = (more) => layoutOf({ ...map, ...more }).nodes.get(3).style;
    expect(style().shape).toBe("none");
    expect(style({ lined: true }).shape).toBe("line");
    // A theme that fills its small topics has no bare words.
    expect(style({ lined: true, theme: "ember" }).shape).toBe("pill");
  });
  test("words are centered, and can be put elsewhere in their box", () => {
    const rows = "Center\n  A long title\n    One\n    Two";
    const map = mapOf(rows, { structure: "table" });
    const place = (more) => {
      const { nodes } = layoutOf(patch(map, [2], more));
      const { dx, dy, width, height, content } = nodes.get(2);
      const right = width - dx - content.width;
      const below = height - dy - content.height;
      return [Math.sign(dx - right), Math.sign(dy - below)].map((x) => x || 0);
    };
    expect(place({})).toEqual([0, 0]);
    expect(place({ vertical: "top" })).toEqual([0, -1]);
    expect(place({ align: "right", vertical: "bottom" })).toEqual([1, 1]);
    // A topic with two lines centers the shorter one.
    const two = mapOf("Center\n  A\n    B", { structure: "right" });
    const text = (more) =>
      layoutOf(patch(two, [3], { text: "Long line\nb", ...more })).nodes.get(3)
        .content.words.align;
    expect([text({}), text({ align: "left" })]).toEqual(["center", "left"]);
    valid(patch(map, [2], { align: "left", vertical: "bottom" }));
    valid({ ...map, lined: true });
  });
  test("what is used again is the same as what is computed anew", () => {
    let seed = 5;
    const random = (most) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % most;
    };
    const places = (map) => {
      const { nodes, groups, ...rest } = layoutOf(map);
      const marks = groups.map((group) => ({
        ...group,
        marks: group.marks.map(({ path, ...mark }) => mark),
      }));
      return JSON.stringify([rest, [...nodes], marks]);
    };
    for (const structure of structures) {
      let map = { ...wild(11, 60), structure };
      const past = [map];
      for (let i = 0; i < 40; i++) {
        const ids = map.topics.map((x) => x.id);
        const any = () => ids[random(ids.length)];
        const id = any();
        map = [
          () => patch(map, [id], { text: "Words " + i }),
          () => patch(map, [id], { done: random(100) }),
          () => patch(map, [id], { color: "#a85a00" }),
          () => patch(map, [id], { structure: structures[random(14)] }),
          () => patch(map, [id], { folded: !random(2) || undefined }),
          () => add(map, { parent: id }, { text: "New" }).map,
          () => moved(map, [id], { parent: any() }),
          () => (map.topics.length > 30 ? removed(map, [id]) : map),
          () => ({ ...map, theme: ["ember", "plum", "meadow"][random(3)] }),
          () => ({ ...map, numbered: !map.numbered || undefined }),
          () => past[random(past.length)],
        ][random(11)]();
        past.push(map);
        expect(places(map)).toBe(places(structuredClone(map)));
      }
    }
  });
});
test("the outline tells everything in few words", () => {
  let map = patch(small, [3], {
    done: 40,
    note: "Two\nlines",
    symbols: ["p1"],
    labels: ["big deal"],
    to: "2027-02-01",
    assignee: "Ada",
  });
  map = summed(map, [3, 4], "Both").map;
  map = related(map, 3, 7).map;
  const area = { id: 40, from: 6, to: 8, text: "Later" };
  map = { ...map, areas: [area] };
  expect(outlineOf(map, { ids: true })).toBe(`- 1. Center
  - 2. A
    - [ ] 3. A1 :p1: #big-deal 40% ..2027-02-01 @Ada
      | Two
      | lines
    - 4. A2
    - 5. A3
    - (sums up 3 “A1”–4 “A2”) 9. Both
  - 6. B
    - 7. B1
  - 8. C

Connections and groups
- 3 “A1” → 7 “B1”
- Group “Later”: 6 “B”, 8 “C”`);
  expect(outlineOf(small, { depth: 1 })).toBe(
    "- Center\n  - A\n    … 3 more below\n  - B\n    … 1 more below\n  - C",
  );
  expect(branchOf(treeOf(small.topics), 2)).toHaveLength(4);
});
