# 047 Tables on the board

Status — Implemented

## Request

The board gets tables. Columns and rows are easy to reorder and to add, separators can be inserted, and the look can be configured, such as another color for odd rows.

## Who and why

People who compare options, plan or document next to their diagrams, and do not want to leave the board for a spreadsheet. Formulas are out of scope.

## Acceptance criteria

- [x] A table is added by choosing its size, from a template or from copied cells of a spreadsheet, CSV or Markdown.
- [x] Rows and columns are dragged to another place by their grips. A line shows where they go. The same can be done with buttons and keys.
- [x] A plus between two rows or columns adds one there, and bars at the edges add one at the end.
- [x] Separators are a strong line after a row or column, or a row with a title across the whole table (since 048 a subheader with cells that can be merged).
- [x] Columns get wider by pulling their border, and as wide as their content by a double click. Rows grow with their text.
- [x] The first row, the first column and the last row can be headers and totals. Headers and totals keep their place while others are moved or sorted.
- [x] Odd rows, even rows or every other column can have another color. The colors, lines, border, font, density and corners can be changed. Rows, columns and single cells can have a color of their own, bold or italic letters and an alignment.
- [x] Rows can be sorted by a column. Rows stay between their separators, and a strong line stays when rows around it are moved.
- [x] Cells are used like in a spreadsheet: arrow keys, Tab, Enter, typing replaces, Delete empties, and copied cells go to and from other programs.
- [x] Every change is one step that can be undone. Screen readers hear which cell is chosen.
- [x] The saved picture shows the table, and agents read its rows with `get_board_objects`.
- [x] A table with 1,000 rows and 12 columns stays fast: a letter takes less than 8 ms.

## Decisions and open questions

- A table is drawn on the board like other objects, so it can be connected, labelled and grouped. It stays level.
- A first press selects the table and moves it. The next click chooses a cell.
- Pulling a corner makes everything larger, also the letters.
- Limits: 1,000 rows, 50 columns and 2,000 letters in a cell.
- Open: formulas and pictures in cells. Cells can be merged since 048.

## Verification

- `bun test ./tests/table.test.mjs`: moving, adding, removing, sorting, separators, stripes, lines, keys, clipboard, undo, grips, the saved picture.
- `bun test ./tests/boards.test.mjs`: what agents read, also of large tables.
- `bun test ./tests/speed.test.mjs` and `node tests/speed.mjs`: 12,000 cells. A letter takes about 3 ms in Chrome.
- `npm test`: adds, fills, arranges, styles, pastes and saves a table with keys and pointer, in Chrome.
- Gaps: only Chrome, and no test with a real screen reader. On touch screens the bars are small.

## Learned

A strong line belongs to the gap between two groups. When it belonged to a row, sorting took it along.
