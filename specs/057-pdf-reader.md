# 057 PDF reader

Status — Implemented

## Request

"but pdf viewer should be perfect, add all features"

## Who and why

People who read decisions, slides, contracts and papers in Literalo. They should not have to download a file to search it, print it or show it to others.

Out of scope: changing a PDF, which means filling in forms, signing, comments and marks of one's own.

## Acceptance criteria

- [x] Given a PDF, words are searched in all pages while typing, with the number of results, next and previous, and choices for case, whole words and accents. Without the last one "sa" finds "są". Results are marked on the page.
- [x] A panel shows small pictures of all pages, the table of contents, layers and attached files. What a PDF does not have is not offered.
- [x] The zoom has steps, the whole page, the width, and any place under the pointer with Ctrl and the wheel or two fingers. Pages do not flash while zooming, and stay sharp when they are large.
- [x] Pages are turned in steps of 90°, and shown one or two beside each other, also with the cover alone.
- [x] Links inside of the document lead to their place, with a way back. Links to the web open in a new tab and show their address. Others do nothing.
- [x] A document is presented page by page on the full screen, and printed.
- [x] The properties name title, author, dates, size of the page, version and program.
- [x] A locked PDF asks for its password and opens with it.
- [x] Page numbers that the document gives itself, such as iv, are shown and can be typed.
- [x] Text is selected across lines without jumping, or the page is moved by hand.
- [x] Literalo opens the page again that was read last on this device.
- [x] East Asian text, fonts that are missing in the file and pictures in JPEG 2000 are shown.
- [x] All of this works with the keyboard, and on a narrow screen.
- [x] As before, nothing in a document runs or loads anything.

## Decisions and open questions

- PDF.js draws and reads, and the page around it is our own. Its ready-made viewer brings its own styles, scripts and form code, which the content security policy would have to allow.
- Results are marked with the highlight interface of the browser. The page is not changed, so marking thousands of words stays fast.
- The browser prints pictures of the pages, because it may not open the file in a frame.
- The password is never stored. Since 060 it is kept until the page is loaded again.
- Standard fonts that a file does not bring along come with Literalo and not from the computer, so a page looks the same everywhere.

## Verification

- `bun test ./tests/documents.test.mjs`: words across lines, joined letters, accents, whole words and lists of pages. A long text is searched in milliseconds.
- `node tests/documents.mjs`: every criterion in Chrome, with files made by the test: contents, links, a script link that must do nothing, layers, attached files, own page numbers, a turned page, Chinese without its font, a JPEG 2000 picture, a password, and a file written by Chrome with fonts inside. It counts the printed sheets, checks the width of a phone, and allows no request to other places and no error in the console.

Gaps: the decoder for JBIG2, which scanners use, is included but was not tried with a real file. Two fingers were only tried through the wheel with Ctrl, not on a touch screen. Forms show their values and cannot be filled in.

## Learned

- Rules for all pictures, such as a margin, also reach pictures that are printed. Look at the printed sheets, not only at the page.
- The area that catches the pointer behind the last chosen word must be selectable itself, otherwise the selection stops there.
