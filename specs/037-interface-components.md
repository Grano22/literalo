# 037 Interface components on the board

Status — Implemented

## Request

The board supports HTML in canvas, so that components in the style of shadcn can be chosen from a library and placed.

## Who and why

People who sketch screens and want real buttons, forms and tables instead of rectangles.

## Acceptance criteria

- [x] A panel offers components for actions, forms, content, navigation and overlays, with a preview of each, and can be searched.
- [x] A component is added by a click, by dragging or by the keyboard.
- [x] Components are real HTML. Changing the size lays them out again instead of stretching them.
- [x] The words in a component can be changed. One line stands for one part, and a mark selects a part.
- [x] Components take a color and have a dark look.
- [x] They are painted with the HTML in canvas interface of the browser where it exists, and look the same in other browsers.
- [x] The saved picture holds them, and they can be edited again.

## Decisions and open questions

- The components are our own, made in the look of shadcn/ui, because its code needs React and Tailwind. No code of it is included.
- Browsers without HTML in canvas draw the same HTML through an SVG picture. Asking people to change the browser instead was considered and dropped.
- People cannot paste HTML of their own. That would let one person run markup in the browser of another. Decide whether a safe subset is wanted.
- The components are pictures of an interface. They cannot be clicked on the board.

## Design

- `ui.ts` describes each component as plain data and turns it into elements or into markup for the saved picture. A new one is an entry there and its name in `ui-panel.ts`.
- `ui-painter.ts` lets the browser lay out the elements inside a hidden canvas and copies them to the board. The copy before stays until the new one is ready.
- Styles live in a shadow root, so those of the page and of the components do not mix.

## Verification

`npm run check`, `tests/ui.test.mjs` (every component with any words, selected parts, amounts, saving) and the Chrome smoke test (`checkComponents` in `drawing-smoke.mjs`: adding, words, the dark look, markup that stays text, the saved picture, and drawing without HTML in canvas). Safari and Firefox were not tested. Programs that show SVG without HTML inside, such as Inkscape, leave the components of a saved picture out.
