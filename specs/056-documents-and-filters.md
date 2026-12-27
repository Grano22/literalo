# 056 Decision records, documents and filters

Status — Implemented

## Request

"add also possibility to add ADRs in the architecture section of the project portfolio (pdf, md etc) apart from the diagrams, we need also pdf preview then for assets so you can see ADRs, we can also create filters (toggleable chips) to show only selected things"

## Who and why

People and agents who want to know why a product is built the way it is, next to the diagrams that show how. They read documents without downloading them first.

Out of scope: writing decision records in Literalo, comments in documents, forms and scripts in PDF files, search in a PDF.

## Acceptance criteria

- [x] Given the architecture section, decision records are added with their own button, as Markdown, PDF, text or picture. They have a group of their own.
- [x] Given an asset that is a PDF, its page shows the pages with zoom, a page number that can be typed, and text that can be selected and read by a screen reader.
- [x] Given an asset that is Markdown, its page shows it formatted, with a switch to the source.
- [x] A document cannot run scripts, load anything from the network or change the page. A damaged or locked PDF says so and can still be downloaded.
- [x] A PDF has up to 50 MiB, like a picture.
- [x] The architecture section and the assets have chips for the kinds of things that are there, with their numbers. Chips are turned on and off, several at once. None means everything.
- [x] Agents save and find decision records with the types they already know.

## Decisions and open questions

- A decision record is an asset with the type "Decision record", like a diagram. Rights, sync, deletion and permissions stay the same.
- PDF.js draws the pages. The viewer of the browser would need a frame, which the content security policy forbids, and looks different everywhere. It is loaded only when a PDF is opened.
- markdown-it, which discussions use too, turns Markdown into HTML without elements of its own, and the sanitizer of Angular looks at it again. Pictures from the web are not loaded, their text is shown.
- Assumption: chips are not kept when the page is left.

## Verification

- `bun test ./tests/documents.test.mjs`: Markdown keeps its meaning, and brings no elements, addresses or pictures of its own.
- `node tests/documents.mjs`: adding decision records in four forms, one above 2 MiB, chips in both places, reading Markdown and its source, a PDF of 40 pages with a script that must not run, page numbers, zoom, words where the page shows them, a locked and a broken file, a narrow screen, and no request to other places.
- `node smoke.mjs`: diagrams work as before.

Gaps: a PDF has no search and no thumbnails, and the cards do not show its first page.

## Learned

- Elements without a height all lie at the same place. A view that asks which page is in the middle must measure them first.
