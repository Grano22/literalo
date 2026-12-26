# 048 Merge cells of a table

Status — Implemented

## Request

Cells of a table can be merged. A title row has all columns until its cells are merged, and there only even groups are allowed. Other cells can be merged in any size, and removing a row makes them smaller by itself. A click on a bar that moves rows must not start a text.

## Who and why

People who group rows and columns of a comparison or a plan. Formulas and pictures in cells stay out of scope.

## Acceptance criteria

- [x] Several chosen cells become one with a button or a key, and one merged cell becomes several again. No words are lost.
- [x] Cells inside the table can be merged in any rectangle. The header, subheader rows and the total are only merged within their own row.
- [x] A subheader row has a cell for each column until they are merged. There, cells are merged as a whole row or in even groups, such as 2 + 2 of 4. Otherwise a message says what is possible.
- [x] Removing a row or column makes merged cells smaller, and keeps their words. Adding one inside makes them larger.
- [x] Moving, sorting, duplicating and pasting work with merged cells and never leave a broken table.
- [x] Arrow keys, Tab, writing, colors and alignment treat a merged cell as one cell.
- [x] A double click on a bar or a plus at the edges does not start a text. Typing while a row is chosen writes in its first cell.
- [x] The saved picture shows merged cells, and agents read which cells are one.
- [x] Tables that were saved before open unchanged: their titles still go across the table.
- [x] The speed limits of spec 047 still hold.

## Decisions and open questions

- “Proportional” means groups of the same size that fill the row. The first column does not count when it is a header.
- Joined cells keep all words: those of a row with a space between them, and rows below each other.
- When columns are added or removed later, groups of a subheader row grow or shrink and may be uneven.
- Moving a row out of a merged cell makes that cell smaller. A row that is dropped in the middle of one lands beside it.

## Verification

- `bun test ./tests/table.test.mjs`: merging, splitting, even groups, adding, removing, moving, sorting, keys, tables of the first version, and 1,500 random changes that lose no word.
- `bun test ./tests/boards.test.mjs`: what agents read of merged cells.
- `bun test ./tests/speed.test.mjs`: a letter in a table with 12,000 cells of which 250 are merged.
- `npm test`: double click on a bar, the message for uneven groups, merging, removing a row and splitting, in Chrome.
- Gaps: only Chrome.

## Learned

Whatever lies outside of an object but belongs to it, such as its bars, has to answer every kind of click. Otherwise the board takes the click.
