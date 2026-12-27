// Documents on a board: pages, the saved file and what agents read.
import { expect, test } from "bun:test";
import { objectsOf, rowsOf } from "../features/mcp/server/board.ts";
import { Editor } from "../features/workspace/web/drawing/editor.ts";
import {
  densityOf,
  imagesIn,
} from "../features/workspace/web/drawing/images.ts";
import { board, geometryOf } from "../features/workspace/web/drawing/pieces.ts";
import { fromSvg, toSvg } from "../features/workspace/web/drawing/svg.ts";

// The editor only needs a canvas to paint on, which nobody looks at here.
globalThis.requestAnimationFrame ??= () => 1;
globalThis.cancelAnimationFrame ??= () => {};
globalThis.HTMLCanvasElement ??= class {};
const canvas = () => {
  const own = { width: 0, height: 0, parentElement: {} };
  return Object.assign(own, { getContext: () => ({ canvas: own }) });
};
const asset = "0b0e7f0a-6a55-4c0e-9a51-3f1d6d3f7a10";
const editorWith = (...images) => {
  const editor = new Editor(canvas(), canvas());
  editor.view.width = editor.view.height = 1000;
  editor.addImages(images, { x: 0, y: 0 });
  return editor;
};
const slides = { asset, width: 1920, height: 1080, pages: 10 };

test("a document shows its first page, a picture stays a picture", () => {
  const editor = editorWith(slides, { asset, width: 100, height: 100 });
  const [doc, picture] = editor.scene.all();
  expect(doc).toMatchObject({ type: "pdf", page: 1, pages: 10, width: 720 });
  expect(picture.type).toBe("image");
  expect("pages" in picture).toBe(false);
  expect(board.safeParse([{ ...doc, page: 0 }]).success).toBe(false);
});
test("a page is turned as wide as before, unless the document is locked", () => {
  const editor = editorWith(slides);
  const [{ id, x, y }] = editor.scene.all();
  editor.turnPage(id, { page: 4, width: 600, height: 800 });
  const turned = { page: 4, x, y, width: 720, height: 960 };
  expect(editor.scene.get(id)).toMatchObject(turned);
  editor.go(true);
  expect(editor.scene.get(id)).toMatchObject({ page: 1, height: 405 });
  editor.select([id]);
  editor.lock(true);
  editor.turnPage(id, { page: 2, width: 600, height: 800 });
  expect(editor.scene.get(id).page).toBe(1);
});
test("pages are laid beside the document, in order and apart", () => {
  const editor = editorWith(slides);
  const [doc] = editor.scene.all();
  const sizes = Array.from({ length: 10 }, (_, i) => ({
    ...{ page: i + 1, width: 100, height: i % 3 ? 50 : 140 },
  }));
  editor.layPages(doc.id, sizes);
  const [, ...pages] = editor.scene.all();
  expect(pages.map((x) => x.page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(new Set(pages.map((x) => x.id)).size).toBe(10);
  for (const a of pages) {
    expect(a.x).toBeGreaterThan(doc.x + doc.width);
    for (const b of pages)
      if (a !== b)
        expect(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
        ).toBe(true);
  }
  // All at once is one step to undo.
  editor.go(true);
  expect(editor.scene.all().length).toBe(1);
});
test("the saved file holds a picture of each page that is shown", () => {
  const editor = editorWith(slides);
  const [doc] = editor.scene.all();
  editor.layPages(doc.id, [{ page: 12, width: 720, height: 405 }]);
  const pieces = editor.scene.all();
  const href = "data:image/webp;base64,AAAA";
  const size = { href, width: 720, height: 405 };
  const svg = toSvg(
    { pieces },
    "Talk",
    (id) => geometryOf(pieces.find((x) => x.id === id)),
    "",
    new Map([
      [asset + "-1", size],
      [asset + "-12", size],
    ]),
  );
  expect([...imagesIn(svg).keys()]).toEqual([asset + "-1", asset + "-12"]);
  expect(svg).toContain(`<use href="#picture-${asset}-12"`);
  expect(fromSvg(svg).pieces).toEqual(pieces);
});
test("agents see the document, its page and how many there are", () => {
  const editor = editorWith(slides);
  const pieces = editor.scene.all();
  expect(rowsOf(pieces, {}).join("\n")).toContain(
    `document (no text) [asset ${asset} page 1 of 10]`,
  );
  expect(objectsOf(pieces, { types: ["pdf"] })[0]).toMatchObject({
    ...{ type: "pdf", kind: "document", asset, page: 1, pages: 10 },
  });
});
test("many pages share the pixels of a file, few get all of them", () => {
  const page = { width: 720, height: 405 };
  expect(densityOf([])).toBe(2);
  expect(densityOf(Array(5).fill(page))).toBe(2);
  const many = densityOf(Array(108).fill(page));
  expect(many).toBeGreaterThan(0.5);
  expect(many ** 2 * 108 * 720 * 405).toBeLessThanOrEqual(12_000_001);
});
