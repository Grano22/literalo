# 034 Sticky notes

Status — Implemented

## Request

Many sticky notes can be added at once, also with copied content. A separator decides how the content becomes notes: bullet points, new lines or an own one. A stack of sticky notes gives the next note, which tears off nicely. The text of sticky notes gets font settings, with handwriting fonts from Google Fonts.

## Who and why

People who collect ideas in a workshop or bring a list from another program and want to sort it on the board.

## Acceptance criteria

- [x] "Add many" turns text into notes. The separator is new lines, empty lines, bullet points, commas, tabs or an own one, and is guessed when text is pasted.
- [x] A preview shows how many notes will be added and what they say. Without text, a number of empty notes is added.
- [x] The notes land in a grid or as one stack, in one color or in mixed colors, and one undo removes them.
- [x] Pasting several lines while the sticky note tool is active offers the same.
- [x] A stack shows its top note and how many are left. Dragging the sheet peels it off, and further away it tears off and becomes a note. Letting go earlier lays it back.
- [x] A stack is moved at its glued strip. It is endless or ends with its last note.
- [x] The next note can also be taken by a button and by the keyboard. Without motion preference nothing flies.
- [x] Notes, texts and shapes have font, size, bold, italic, alignment and text color. Notes find their size by themselves unless one is chosen.
- [x] Handwriting fonts also show Polish letters, work offline and look the same in the saved picture.

## Decisions and open questions

- Literalo serves the fonts itself, so no browser asks Google for them. They have the Open Font License.
- A stack keeps the texts of its next notes, so a list can be worked through one by one.
- A chosen size may be too large for a note. The text then runs over its edge, as with shapes.

## Design

- `fonts.ts` lists the fonts, loads them on first use and puts the used ones into saved files. A new font is one row and its `@fontsource` package. `scripts/library.mjs` copies the files into `public/library` before every build, together with their licenses.
- `split.ts` turns text into notes and guesses the separator. `pads.ts` takes notes from a stack.
- `peel.ts` holds the fold, its painting and the short movements. They run on the upper canvas, so the board is not painted again.

## Verification

`npm run check`, `tests/notes.test.mjs` (separators, stacks, the paper of a fold stays the same) and the Chrome smoke test (`drawing-smoke.mjs`: pasting, own separator, fonts with Polish letters, tearing off, laying back, moving the stack, button and keyboard, the saved picture).

## Learned

Every `@fontsource` font is split by letters. Without the part `latin-ext` Polish letters come from another font.
