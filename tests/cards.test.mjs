import { expect, test } from "bun:test";
import {
  addressOf,
  isAddress,
} from "../features/workspace/web/drawing/address.ts";
import {
  cardKinds,
  cardOf,
  cardUi,
  only,
  ticketFields,
  timeOf,
} from "../features/workspace/web/drawing/cards.ts";
import { board, geometryOf } from "../features/workspace/web/drawing/pieces.ts";
import { fromSvg, toSvg } from "../features/workspace/web/drawing/svg.ts";
import { markupOf } from "../features/workspace/web/drawing/ui.ts";

const place = { id: 1, z: 1, x: 0, y: 0, width: 280, height: 200 };
const card = { ...place, type: "card", kind: "task", fill: "#ffffff" };
const full = {
  ...card,
  text: "Pay by <card>",
  body: 'Fast & "safe"',
  status: "Review",
  labels: [{ text: "Urgent", color: "red" }],
  tags: ["shop"],
  from: "2027-05-12",
  to: "2027-06-03",
  assignee: "Ada Lovelace",
  owner: "Platform team",
  color: "#b3263f",
  stroke: 3,
  dash: "dashed",
  href: "https://example.com/?a=1&b=2",
};
const save = (piece) => {
  const pieces = board.parse([piece]);
  return toSvg({ pieces }, "Card", () => geometryOf(pieces[0]));
};
test("only web pages become links", () => {
  for (const bad of [
    "javascript:alert(1)",
    " JavaScript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,x",
    "file:///etc/passwd",
    "mailto:a@example.com",
    "two words",
    "word",
    "",
  ]) {
    expect(addressOf(bad)).toBeUndefined();
    expect(board.safeParse([{ ...card, href: bad }]).success).toBe(false);
  }
  expect(addressOf("example.com/a b".replace(" ", "%20"))).toBe(
    "https://example.com/a%20b",
  );
  expect(addressOf(" http://localhost:4311/x ")).toBe(
    "http://localhost:4311/x",
  );
  expect(addressOf("example.com:8080")).toBe("https://example.com:8080/");
  expect(isAddress("https://example.com")).toBe(true);
});
test("a full card is saved with its picture and opens again", () => {
  const svg = save(full);
  expect(fromSvg(svg).pieces).toEqual([full]);
  const picture = svg.slice(svg.indexOf("</metadata>"));
  expect(picture).toContain("Pay by &#60;card&#62;");
  expect(picture).toContain("--edge:3px dashed #b3263f");
  expect(picture).toContain('<a href="https://example.com/?a=1&amp;b=2"');
  expect(picture).toContain("AL");
  expect(picture).not.toContain("<card>");
});
test("what is empty takes no room", () => {
  for (const kind of cardKinds) {
    const markup = markupOf(cardUi({ ...card, kind }));
    expect(markup).toContain("Untitled");
    expect(markup).not.toMatch(/class="(chip|tag|people|wrap)|undefined/);
  }
});
test("a connected card is filled in and shows a chain", () => {
  const record = "3a4f0c1e-5b7d-4c2a-9e61-0d8b7f6a5c43";
  const data = {
    Status: "Review",
    Assignee: "Ada",
    From: "2027-05-12",
    Tags: "a, b,",
  };
  const values = cardOf({ kind: "Ticket", title: "Pay", data });
  expect(only(values)).toEqual({
    text: "Pay",
    status: "Review",
    assignee: "Ada",
    from: "2027-05-12",
    tags: ["a", "b"],
  });
  expect(only(ticketFields(values))).toEqual({ ...data, Tags: "a, b" });
  const [connected] = board.parse([{ ...card, ...only(values), record }]);
  expect(markupOf(cardUi(connected))).toMatch(/class="linked".*#3a4f0c1e/);
  const { record: _, ...own } = connected;
  expect(markupOf(cardUi(own))).not.toContain("linked");
});
test("a time can miss one end", () => {
  expect(timeOf({})).toBe("");
  expect(timeOf({ from: "2027-05-12" })).toBe("From May 12, 2027");
  expect(timeOf({ to: "2027-05-12" })).toBe("Until May 12, 2027");
  expect(timeOf({ from: "2027-05-12", to: "2027-06-03" })).toMatch(
    /^May 12\s–\sJun 3, 2027$/,
  );
});
test("notes take a border, and none by default", () => {
  const note = { ...place, type: "note", fill: "#fff1a1" };
  expect(save(note)).not.toContain("stroke=");
  expect(save({ ...note, color: "#b3263f", stroke: 3 })).toContain(
    'stroke="#b3263f" stroke-width="3"',
  );
});
