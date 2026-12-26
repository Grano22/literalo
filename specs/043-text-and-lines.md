# 043 Text and lines on the board

Status — Implemented

## Request

Text is centered by default, and can be put to the left, right, top and bottom of its box. Small topics of a mind map have their words in the middle, with a gap in the line, or on the line. Lines never run through topics when many are added. The icons of the shapes are centered.

## Who and why

People who draw mind maps and notes and expect them to look tidy without work.

## Acceptance criteria

- [x] Text in shapes, notes and stacks can be at the top, in the middle or at the bottom, and left, centered or right. It starts in the middle.
- [x] Words of topics are centered and can be aligned. In cells that are higher than their words, also at the top or bottom.
- [x] The line of a bare topic ends before its words and goes on behind them. For the whole map or one topic, the words can stand on the line instead.
- [x] No line runs through words, for all 14 arrangements of a branch inside all 14 arrangements of a map.
- [x] The icons of the shapes are in the middle of their buttons.

## Decisions and open questions

- A branch always opens away from its parent. "Both sides" for a branch on the left therefore opens to the left. Below a topic of an organization chart it still uses both sides.
- Roads stop at bare words and go on behind them. Filled topics stay on the road.
- Text without a box keeps starting at the left, because there is nothing to center it in.
- Text that is too high for its box stays in the middle.

## Verification

- `bun test ./tests/mind.test.mjs`: 3,136 maps are searched for lines through words. Before, 95 of 196 combinations had some.
- `bun test ./tests/notes.test.mjs`: places of text in notes and figures.
- `npm test`: the buttons in Chrome. Screenshots of the case that was reported were looked at.
- Gaps: only Chrome. The alignment of topics is not written to XMind files.

## Learned

Check every arrangement inside every other one, because people combine them.
