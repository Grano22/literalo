import { expect, test } from "bun:test";
import { imagesIn } from "../features/workspace/web/drawing/images.ts";
import { fromSvg, toSvg } from "../features/workspace/web/drawing/svg.ts";
import { board, geometryOf } from "../features/workspace/web/drawing/pieces.ts";

const asset = "0b0e7f0a-6a55-4c0e-9a51-3f1d6d3f7a10";
const box = { type: "image", asset, x: 0, y: 0 };
const pieces = board.parse([
  { ...box, id: 1, z: 1, width: 200, height: 100 },
  { ...box, id: 2, z: 2, width: 50, height: 25 },
]);
const file = (href) =>
  toSvg(
    { pieces },
    "Two",
    (id) => geometryOf(pieces[id - 1]),
    "",
    new Map([[asset, { href, width: 200, height: 100 }]]),
  );
test("a picture is stored once and used at every size", () => {
  const svg = file("data:image/webp;base64,AAAA");
  expect(svg.match(/data:image/g).length).toBe(1);
  expect(svg).toContain(`<use href="#picture-${asset}" transform="scale(1)"/>`);
  expect(svg).toContain(
    `<use href="#picture-${asset}" transform="scale(0.25)"/>`,
  );
  expect(imagesIn(svg).get(asset)).toEqual({
    address: "data:image/webp;base64,AAAA",
    type: "image/webp",
  });
  expect(fromSvg(svg).pieces).toEqual(pieces);
});
test("only pictures are taken from a file, and assets are named by ID", () => {
  for (const href of [
    "https://example.com/a.png",
    "/rpc/save",
    "data:text/html,<b>",
    "javascript:alert(1)",
  ])
    expect(imagesIn(file(href)).size).toBe(0);
  const wrong = { ...pieces[0], asset: "../../account" };
  expect(board.safeParse([wrong]).success).toBe(false);
});
