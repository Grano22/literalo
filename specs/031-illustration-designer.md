# 031 Illustration Designer

Status — Implemented. The page was replaced by the [board editor](033-board-editor.md).

## Request

The assets page gets "Add illustration", which opens a drawing page ready to draw freely. A correction model can turn free drawings into figures from a set the user enables, including letters and glyphs.

## Who and why

People who sketch an idea, an icon or a diagram for a product and want a clean result without another program.

## Acceptance criteria

- [x] "Add illustration" opens a page with its own address, where the pen is active at once.
- [x] People draw with a mouse, pen or finger, write text, move, resize and erase, and take steps back and forward.
- [x] With correction on, a drawing becomes the most similar enabled figure after a short pause. Other candidates and the original drawing stay one click away.
- [x] Figures are enabled one by one or by group: shapes, capitals, small letters, digits and signs. The choice is remembered in this browser.
- [x] A drawing that resembles nothing stays as it is.
- [x] The result is saved as an SVG asset with name and license, and can be edited again.
- [x] Unsaved work survives a reload.
- [x] Without a pointer, figures and text can be inserted, moved, resized and removed with the keyboard.
- [x] The colors of the style guide are offered first.
- [x] Drawing, moving and erasing keep 60 frames per second with 10,000 shapes.

## Decisions and open questions

- The correction model compares strokes with templates in the browser. Drawings are not sent to a service, it works offline and adds no dependency. A trained or hosted model could later understand whole sketches.
- Shapes are enabled at first. Letters and digits are off, because a circle, an O and a zero look the same.
- Unsaved drawings stay in the session storage of the tab and end with it.
- Agents can add SVG files as assets, but not drawings that the designer can edit.

## Design

Further features should extend these parts instead of the page:

- `scene.ts` holds the shapes and their history. A step is a list of changes (command pattern), so undo costs as much as the change and not as the drawing. Shapes are never modified, so boxes, lines and paths computed from them are cached by shape.
- `grid.ts` is a spatial hash. Searching, erasing and repainting look only at what is near.
- `renderer.ts` paints two canvas layers. Finished shapes repaint only in changed areas, once per frame. A growing line adds only its new part.
- `tools.ts` holds one object per tool (strategy pattern). A tool sees the scene and the renderer, not the page.
- `recognize.ts` and `figures.ts` are the correction model. A new figure is one row with a path.
- None of these files knows Angular.

## Verification

`npm run check`, `tests/drawing.test.mjs` (1,900 simulated unsteady drawings: at least 95 % right in each group, scribbles unchanged, SVG files), `tests/scene.test.mjs` (the index against a plain search, history, cost of a step with 20,000 shapes) and the Chrome smoke test (`drawing-smoke.mjs`: mouse, correction, letters, keyboard, reload, saving, editing again, phone width).

Measured in Chrome on one computer with 10,000 shapes: 95 % of the frames within 16.7 ms and no long task while drawing, moving and erasing. A search among 20,000 shapes takes about 0.04 ms.

The recognition was measured with simulated drawings that come from the same templates. Real handwriting will do worse, so its rate is still to be measured with people.

## Learned

A scribble fills its box and therefore resembles many figures. Comparing the length of the lines as well tells them apart.
