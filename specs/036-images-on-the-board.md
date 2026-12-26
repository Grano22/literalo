# 036 Images on the board

Status — Implemented

## Request

Images from the assets of the product, or from a URL, can be added to the board.

## Who and why

People who arrange screenshots, photos and logos, or draw and write on top of them.

## Acceptance criteria

- [x] A panel lists the pictures of the product and adds one by a click, by dragging or by the keyboard.
- [x] A picture can be fetched from a web address, chosen from this device, dropped onto the board or pasted.
- [x] New pictures become assets of the product. A web address is kept as their source.
- [x] Pictures keep their proportions, can have a caption and hold connectors.
- [x] The saved illustration holds its pictures, made as small as they are shown, and stays below 2 MiB.
- [x] Deleting an asset does not take it from illustrations that were saved with it.
- [x] Large photos are made smaller instead of being refused.

## Decisions and open questions

- A board stores only which asset it shows, so drafts stay small and a picture is never sent twice.
- New pictures have no license yet and are marked in the assets, as every asset without one. The board does not ask, because that would interrupt drawing.

## Design

- `images.ts` makes pictures smaller and writes them into the file, each only once. When the file would be too large, all of them get fewer pixels.
- New pictures go through the same checks and the same guarded fetching as other assets (029).
- A saved file brings its pictures along. They are used when an asset is gone.

## Verification

`npm run check`, `tests/images.test.mjs` (pictures in the file and what is accepted from it) and the Chrome smoke test (`checkImages` in `drawing-smoke.mjs`: pasting, dropping, a web address, the list, a wrong file, caption, proportions, saving, a deleted asset). The web address is answered by the test, because tests stay offline.
