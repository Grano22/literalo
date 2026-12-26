# 035 Icons and architecture components

Status — Implemented

## Request

The board gets more icon libraries and a way to add icons. It also gets components for AWS, Google Cloud and other clouds, and universal ones. They should be CC0 or free to use, or made by ourselves.

## Who and why

People who draw architecture diagrams, and people who want a symbol instead of a drawing.

## Acceptance criteria

- [x] The board offers Lucide, Tabler, Phosphor, Simple Icons and SVG Logos, with a search over all of them.
- [x] Components for AWS, Google Cloud, Azure, Kubernetes, data and messaging products, and universal ones can be searched and added.
- [x] An icon is added by a click, by dragging it onto the board or by the keyboard.
- [x] Components have a label below, which can be changed. Connectors attach to them.
- [x] Icons of one color take a color. Icons keep their proportions.
- [x] Icons stay sharp at every zoom, and the board stays smooth with many of them.
- [x] The saved picture holds its icons and needs no other file.
- [x] Licenses of all libraries can be read in the app.

## Decisions and open questions

- Only libraries with CC0, MIT or ISC license are included. The official icon packages of AWS, Google and Microsoft are not, because their terms allow diagrams but do not clearly allow shipping the files inside a product.
- AWS services come from the CC0 set SVG Logos. Services of Google Cloud and Azure that no free set has are own tiles: a free glyph on a colored square, not the official artwork.
- Names and logos remain trademarks of their owners, whatever the license of the drawing says.

## Design

- `icons.ts` loads names and icons, and turns an icon into a picture. `scripts/library.mjs` writes each set as a list of names and files of 80 icons, so the page loads only what is shown. It stops the build when an icon has active content.
- `catalog.ts` holds the components. A new one is one row with a name and an icon, and a color when it needs a tile.
- `pictures.ts` keeps painted copies in a few sizes, so many icons cost little.
- A board stores only the name of an icon. The saved picture holds the icon itself.

## Verification

`npm run check`, `tests/icons.test.mjs` (every component has its icon, no active content, no names shared between icons, search) and the Chrome smoke test (`checkIcons` in `drawing-smoke.mjs`: dragging, clicking, keyboard, color, connector, label, the saved picture, licenses).

## Learned

Simple Icons hides logos whose owners asked for that, such as those of Microsoft. They are left out here as well.
