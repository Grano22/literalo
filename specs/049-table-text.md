# 049 Text settings in tables

Status — Implemented

## Request

Text in a table can be aligned, colored and set in any font. People choose what happens to text that is too long: trimmed, wrapped, broken and so on. All of it is set for the whole table and can be different for a cell.

## Who and why

People whose tables hold long names, numbers and descriptions at once. Formulas and formatted parts inside of a text are out of scope.

## Acceptance criteria

- [x] Font, size, bold, italic, underline, strikethrough, color, and the place of the text from left to right and from top to bottom are set for the whole table, for chosen columns, and for chosen rows and cells.
- [x] Long text is wrapped between words, broken anywhere, trimmed with “…”, cut off, or made smaller until it fits. This is also set for the table, columns, rows and cells.
- [x] Trimmed and cut text uses as many lines as the height of the row allows, so a higher row shows more.
- [x] A cell without a setting of its own follows its column, and then the table. One button removes all own settings.
- [x] A cell can also differ in the other direction, such as thin letters in a header or the standard font in a table with another one.
- [x] While writing, the whole text is shown, also when it is trimmed. Agents, copying and searching always get the whole text.
- [x] New rows look like their columns.
- [x] The saved picture looks the same and carries its fonts.
- [x] Pulling a corner of the table also changes the sizes that cells have of their own.
- [x] The speed limits of specs 047 and 048 still hold.

## Decisions and open questions

- A color of a column does not change its header and subheaders, because it could not be read there.
- Text that is made smaller keeps at least 40 % of its size, and is wrapped from there on.
- Open: text that flows over empty cells beside it.

## Verification

- `bun test ./tests/table.test.mjs`: all ways to handle long text, heights, merged cells, what wins over what, settings for cells, rows, columns and the table, writing, and saving.
- `bun test ./tests/speed.test.mjs`: a letter and painting in a table with 12,000 long cells that all have a look of their own.
- `npm test`: the text menu of cells, the settings of the table, trimming and writing, in Chrome.
- Gaps: only Chrome.

## Learned

A setting that a cell can take from somewhere else needs three values: on, off and not set.
