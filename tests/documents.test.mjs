// Markdown becomes text elements only, before Angular looks at it again.
import { expect, test } from "bun:test";
import { countKinds } from "../features/workspace/web/chips";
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
