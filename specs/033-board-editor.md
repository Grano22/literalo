# 033 Board editor

Status — Implemented

## Request

The Illustration Designer should be an editor on the level of Miro: a select tool, a drawing tool, and after drawing it must be possible to select things and objects and still change their correction.

It gets a grid. An asset format such as logo or diagram shows its boundary on the board, and without a format there is none. Frames work as in Miro.

## Who and why

People who think in sketches and diagrams. They draw first and arrange, connect and correct later.

## Acceptance criteria

- [x] The board is endless. People pan with the wheel, the hand tool, the space key or two fingers, zoom at the pointer, fit everything and see an overview map.
- [x] Select takes one or many objects by click, Shift and click, or a frame around them. They are moved, resized, rotated, copied, aligned, distributed, grouped, locked, ordered and deleted together.
- [x] Objects snap to the edges and centers of others while they move.
- [x] Every drawing keeps its strokes. Selecting it later, also after saving, offers similar figures, all other figures and the original drawing.
- [x] Several selected drawings can be corrected at once.
- [x] Besides the pen there are a highlighter, shapes, sticky notes, text, connectors, frames and an eraser.
- [x] Shapes, notes and connectors hold text, which is edited in place.
- [x] Connectors stay attached when objects move. They are straight, curved or in right angles. A drawn arrow that touches objects becomes such a connector.
- [x] A toolbar at the selection offers only what fits it.
- [x] Everything except free drawing works with the keyboard, and the usual shortcuts work.
- [x] The grid shows dots, lines or nothing, and objects can snap to it.
- [x] A format such as logo, icon, diagram or slide shows its boundary, and the saved picture ends there. Without a format there is no boundary, and the picture fits its content.
- [x] Frames have a title and preset sizes, take their content along when they move, and are listed to jump to them.
- [x] Illustrations saved with the first designer open.
- [x] Panning, zooming, drawing and moving stay smooth with 10,000 objects.

## Decisions and open questions

- The board fills the window. Breadcrumbs stay, and unsaved work survives leaving.
- Working on one board at the same time, comments on it, images and templates are not part of this change.
- A format is laid around an existing drawing and takes in more of the board when the drawing is larger. The saved picture keeps the size of the format.
- Frames cannot be turned.
- This editor replaces the page of [031](031-illustration-designer.md). Its correction model stays.

## Design

The files in `features/workspace/web/drawing/` do not know Angular, except `designer.ts` and `parts.ts`. Further features should extend these parts:

- `pieces.ts` is the model: shapes, notes, texts, frames and links as Zod schemas. A piece is never modified, so everything computed from it is cached by piece. A corrected shape keeps its strokes in `ink`.
- `scene.ts` holds the pieces with a spatial hash (`grid.ts`), an index of the links at each piece, and the history. A step is a list of changes (command pattern), so undo costs as much as the change.
- `editor.ts` is the one entry for the page: selection, correction, arranging, clipboard and writing (facade).
- `tools.ts` holds one object per tool (strategy pattern).
- `renderer.ts` paints two canvas layers. The lower one repaints only changed areas, and panning copies what is already there.
- `links.ts` finds the way of connectors, `snap.ts` the near edges, `correct.ts` connects the correction model with the pieces.
- `formats.ts` and `figures.ts` are lists. A new format or figure is one row.
- `svg.ts` saves and reads files, also those of the first designer.

## Verification

`npm run check`, `tests/drawing.test.mjs` (1,900 simulated drawings, correcting and back, SVG files, formats, files of the first designer), `tests/scene.test.mjs` (index, history, links, turning, zooming, snapping, cost of a step with 20,000 pieces) and the Chrome smoke test (`drawing-smoke.mjs`) in three parts: drawing, changing the correction before and after saving, format and phone width; arranging, frames, grid, highlighter and two fingers; working with the keyboard and correcting several drawings at once.

Measured in Chrome on one computer with 10,000 objects: 95 % of the frames within 16.7 ms and no long task while panning, zooming, drawing, moving one object and selecting. Moving all 10,000 at once stays within 16.7 ms at 10 % zoom. At 35 % zoom 95 % of its frames took at most 33 ms and the longest 50 ms.

The recognition was measured with simulated drawings. Its rate with real handwriting is still unknown.

## Learned

- A text field that is reused for the next object carries the old text into it. Every object needs its own field.
- A toolbar placed near the right edge shrinks and grows tall, and then covers the board. It needs its natural width.
