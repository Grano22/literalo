// Markdown becomes text elements only, before Angular looks at it again.
import { expect, test } from "bun:test";
import { countKinds } from "../features/workspace/web/chips";
import { find, pagesIn } from "../features/workspace/web/documents/find.ts";
import { toHtml } from "../features/workspace/web/documents/render";

test("Markdown keeps its meaning", () => {
  const html = toHtml(
    "\uFEFF# ADR 7\n\n**Status** · Accepted\n\n- [x] done\n- [ ] open\n\n| a | b |\n|---|---|\n| 1 | `x<y` |\n\n```sql\nSELECT '<b>';\n```\n",
  );
  expect(html).toStartWith("<h3>ADR 7</h3>");
  expect(html).toContain("<strong>Status</strong>");
  expect(html).toMatch(/☑ done[^]*☐ open/);
  expect(html).toContain("<code>x&lt;y</code>");
  expect(html).toContain("SELECT '&lt;b&gt;';");
  expect(toHtml("####### deep\n\n###### six")).toContain("<h6>six</h6>");
});

test("Markdown brings no HTML, address or picture of its own", () => {
  const html = toHtml(
    [
      "<script>alert(1)</script>",
      "<img src=https://a.invalid/x onerror=alert(1)> <iframe src=//a.invalid>",
      "a<br>b <!-- note --> <b onclick=alert(1)>c</b>",
      '[one](javascript:alert(1)) [two](https://a.invalid/?a=1&b="2) [three](../x.md) [four](data:text/html,x)',
      "![a picture](https://a.invalid/p.png) ![](https://a.invalid/q.png)",
      "[ref]\n\n[ref]: JaVaScRiPt:alert(1)",
      '```"><script>\ncode\n```',
    ].join("\n\n"),
  );
  const tags = [...html.matchAll(/<([a-z][a-z0-9]*)([^>]*)>/gi)];
  expect([...new Set(tags.map(([, name]) => name))].sort()).toEqual([
    "a",
    "code",
    "p",
    "pre",
  ]);
  expect(html.match(/<a /g)).toHaveLength(1);
  expect(html).toContain('target="_blank" rel="noopener noreferrer">two</a>');
  expect(html).not.toMatch(/<[^>]*(javascript:|\son\w+=|src=)/i);
  expect(html).toContain("[a picture]");
});

test("chips count what is there, in their order", () => {
  expect(
    countKinds(
      ["b", "a", "b", "z"],
      [
        ["a", "A"],
        ["b", "B"],
        ["c", "C"],
      ],
    ),
  ).toEqual([
    { id: "a", label: "A", count: 1 },
    { id: "b", label: "B", count: 2 },
  ]);
});

const assert = (value, wanted) => expect(value).toEqual(wanted);
const parts = (...lines) =>
  lines.map((str) => ({
    str: str.replace("\n", ""),
    hasEOL: str.endsWith("\n"),
  }));
const words = (all, wanted) =>
  find(all, wanted).map(({ from, to }) => {
    const [first, last] = [all[from.part].str, all[to.part].str];
    return from.part === to.part
      ? first.slice(from.at, to.at)
      : first.slice(from.at) + "|" + last.slice(0, to.at);
  });
test("A search finds what people read, however it is cut", () => {
  const page = parts(
    "Dane tek",
    "stowe są\n",
    "trudne! Są, ŁÓDŹ, exam-\n",
    "ple ﬁle",
    " x",
  );
  assert(words(page, { text: "tekstowe" }), ["tek|stowe"]);
  assert(words(page, { text: "są  trudne" }), ["są|trudne"]);
  assert(words(page, { text: "sa" }), ["są", "Są"]);
  assert(words(page, { text: "sa", accents: true }), []);
  assert(words(page, { text: "są", case: true, accents: true }), ["są"]);
  assert(words(page, { text: "lodz" }), ["ŁÓDŹ"]);
  assert(words(page, { text: "example" }), ["exam-|ple"]);
  assert(words(page, { text: "file" }), ["ﬁle"]);
  assert(words(page, { text: "rud" }), ["rud"]);
  assert(words(page, { text: "rud", words: true }), []);
  assert(words(page, { text: "trudne", words: true }), ["trudne"]);
  assert(words(page, { text: " " }), []);
  // A letter and its sign can be two characters, or two units long.
  const signs = parts("a\u0308b 😀 c");
  assert(words(signs, { text: "ab" }), ["a\u0308b"]);
  assert(words(signs, { text: "😀" }), ["😀"]);
  assert(words(signs, { text: "c" }), ["c"]);
  assert(words(parts("-\n", "- a"), { text: "- - a" }), ["-|- a"]);
});
test("Long texts are searched at once", () => {
  const page = parts(...Array(20_000).fill("some words of a page\n"));
  const start = performance.now();
  assert(find(page, { text: "words of" }).length, 20_000);
  expect(performance.now() - start).toBeLessThan(1500);
});
test("Pages are named like people write them", () => {
  assert(pagesIn("2-4, 9", 10), [2, 3, 4, 9]);
  assert(pagesIn("9; 2–3, 2", 10), [9, 2, 3]);
  assert(pagesIn("8-", 10), [8, 9, 10]);
  assert(pagesIn("-2", 10), [1, 2]);
  for (const wrong of ["", "0", "11", "4-2", "a", "1 2", "1-2-3", "-"])
    if (wrong !== "-") assert(pagesIn(wrong, 10), undefined);
});
