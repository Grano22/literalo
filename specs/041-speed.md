# 041 Speed of the board

Status — Implemented

## Request

Work on the board has to take milliseconds, be smooth and never block the page. Automated tests keep it that way.

## Who and why

People who work with large boards and maps. Out of scope: the speed of the server and of other pages.

## Acceptance criteria

Measured with a mind map of 4,041 topics.

- [x] Writing, undo, search, selecting and moving the view need less than 10 ms of work in Chrome, and a new topic less than 16 ms.
- [x] Another arrangement of the whole map needs less than 45 ms and another theme less than 75 ms.
- [x] No step, also opening, saving and importing, keeps the page busy for longer than 60 ms at once.
- [x] A map with 5,000 topics fits into the limit for a file.
- [x] What is used again is always the same as what would be computed anew.
- [x] `npm run check` fails when the work behind the board becomes slower, and `npm test` and `task test:binary` fail when the page does.

## Decisions and open questions

- Only the branches that changed are arranged again. Everything else is taken from the last time.
- There is one record for each topic with everything computed for it, because many weak references made cleaning the memory slow.
- Topics that look the same share one style, and neighbouring lines of the same look are one path. That made files 20 to 45 % smaller.
- Parts of the panel are only built while they are open.
- Slower computers get more time: the same small piece of work is measured first and scales all limits. They never get stricter than written.
- Another theme changes every topic. Its work is spread over two tasks and takes about 55 ms, which is above the 50 ms we aimed for.
- Assumption: a queue or worker is not needed, because no step blocks for longer than 60 ms. Reconsider it for maps that are much larger.

## Verification

- `bun test ./tests/speed.test.mjs`: 10 limits without a browser. Without the cache three of them fail, as they should.
- `node tests/speed.mjs`: 21 steps in Chrome, with the time of each in a table.
- `bun test ./tests/mind.test.mjs`: 560 random changes in all 14 arrangements compared with a new computation.
- Gaps: only Chrome on a fast computer was measured. Boards with 10,000 other objects are only measured without a browser.

## Learned

Measure the work of the processor, not the time until something is visible, because waiting for the screen hides or adds up to a frame.
