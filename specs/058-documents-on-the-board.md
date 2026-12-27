# 058 Documents on the board

Status — Implemented

## Request

"also add it as a possible frame for our illustration paint editor miro like", with a picture of a document on a board: its name, page 1 of 108 with arrows, bookmark, copies, present, download, lock and more.

## Who and why

People who work with slides and papers on a board: they put a document beside their notes, turn to the page they talk about, or lay out all pages to write on them.

## Acceptance criteria

- [x] Given a board, a PDF is added like a picture: from the assets, a file, by dropping, pasting or from an address.
- [x] It shows one page. The selection toolbar has the name, the page number to type, arrows, the table of contents, "Extract pages", "Read", "Present" and "Download". Locking works as for everything else.
- [x] Pages are drawn as sharp as the zoom asks for, and the board stays fluent while they are drawn.
- [x] "Extract pages" lays all pages, or a range such as 2-5, 9, beside the document as objects of their own.
- [x] "Read" opens the whole reader over the board. The page found there can be shown on the board.
- [x] A document has a caption, labels, reactions, connectors and a link like a picture, and keeps its proportions.
- [x] The saved illustration shows the page. It is still shown when the asset was deleted.
- [x] Agents see the asset, the page and the number of pages.

## Decisions and open questions

- A document is a new type of object, `pdf`. It names the asset and never contains the file.
- Turning to a page with other proportions keeps the width.
- Assumption: a locked document cannot be turned, because everybody would see another page.
- A page is drawn with up to 4096 pixels on its longer side. When the view is closer than that, it gets blurry.
- At most 300 pages are laid on the board at once.
- Presenting a document from the board does not turn the page on the board.

## Verification

- `bun test ./tests/papers.test.mjs`: placing, turning, undoing, locking, laying out pages, the saved file and what agents read.
- `node tests/board-documents.mjs`: all of it in Chrome, with the pixels of the board, a document that is locked by a password, the saved SVG, and the board after the asset was deleted.
- `node tests/many-pages.mjs`: a document with 108 pages, all laid on the board, is saved in about a second and the page never stands still for long.
- `node smoke.mjs` and `node tests/speed.mjs`: pictures and the speed of the board are as before.

Gaps: a document with a password cannot be placed. Many extracted pages get fewer pixels in the saved picture, so that it stays below 2 MiB. In the designer they stay sharp.

## Learned

- An outlet on an element puts its content behind the element, not into it. The landmark of the table of contents was empty, and only a test that looks for roles noticed.
- Compressing pictures with `toDataURL` stops the page. `toBlob` does the same beside it. Asking for as many pixels as fit from the start spared most of the time.
