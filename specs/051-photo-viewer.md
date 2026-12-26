# 051 Photo viewer

Status — Implemented

## Request

Pictures get a viewer that zooms in and out, shows them 1:1, turns the preview, changes properties such as brightness, and lays a grid over them. It tells the resolution, the color mode (grayscale, indexed and so on) and the metadata of the various formats, such as EXIF and the place a photo was taken. For SVG and similar files it lists the layers inside.

## Who and why

People who collect pictures for a product and have to judge quality, size, origin and rights without another program. Changing the stored file, drawing on it and reading camera RAW files are out of scope.

## Acceptance criteria

- [x] The page of a picture shows it in the viewer. It is zoomed with wheel, pinch, buttons and keys around the pointer, moved by dragging or arrow keys, fitted, and shown 1:1, where one pixel of the picture is one of the screen.
- [x] The preview is turned by 90° or any angle and mirrored. The stored file stays as it is.
- [x] Exposure, brightness, contrast, gamma, highlights, shadows, saturation, temperature, tint and hue are changed at once, compared with the original and reset. Colors can be inverted.
- [x] Gray, red, green, blue or transparency are shown alone, and lost highlights and shadows are marked.
- [x] A grid of pixels, thirds or squares of any size is laid over the picture in any color.
- [x] The position and color under the pointer are shown, and a histogram of all channels.
- [x] Resolution, megapixels, aspect ratio, color mode, bits, density, print size, color profile, size of the file, and what only some formats have: progressive, chroma sampling, quality, palette, frames.
- [x] EXIF, GPS, IPTC, XMP, ICC and text of PNG, comments of JPEG and GIF are listed, and the values can be copied. The place is shown with a link to a map, which nothing opens by itself.
- [x] The layers of an SVG are a tree. Each is hidden, shown or pointed out. Animated pictures are played, stopped and looked at frame by frame.
- [x] The picture is saved as PNG, JPEG or WebP as it is seen, in full resolution and without metadata.
- [x] Photos up to 50 MiB are assets.
- [x] Files cannot run code or load anything from elsewhere, and damaged ones do not break the page.
- [x] Everything can be used with the keyboard and has a name for screen readers.

## Decisions and open questions

- Changes are for looking only. They are not stored with the asset.
- 100 % means pixels of the screen, not of the page, so that a picture is sharp at 1:1.
- Names of metadata fields are those of their standards and are not translated.
- Pictures above 2 MiB are kept like 3D models, in parts. SVG stays at 2 MiB, because it is read as a whole.
- Open: TIFF, HEIC, RAW and PSD, which browsers do not show; removing metadata from the stored file.

## Verification

- `bun test ./tests/photos.test.mjs`: metadata of handmade JPEG, PNG, GIF and WebP files, impossible places, text that unpacks to far too much, 1,500 damaged files, places on screen and picture, limits.
- `node tests/models.mjs`: photos above 2 MiB in parts, refused photos above 50 MiB and refused large SVG files.
- `node smoke.mjs`: `photo-smoke.mjs` compares colors on the screen after changes, channels, turning, mirroring, 1:1, grids, frames and layers, saves pictures and checks their size and that no metadata is left, and checks that nothing in an SVG runs and no other server is asked.
- By hand with public samples, which are not in the repository: photos of several cameras with GPS, IPTC, XMP and ICC, a turned photo, AVIF, an animated PNG and a large SVG. A photo of 54 megapixels opened in 0.3 seconds, was zoomed with at most 19 ms between two frames, and was saved in 0.6 seconds.

Gaps: touch was not tried on a device. AVIF has only damaged files in the automatic tests, because nothing here can write it. Only Chrome was tried. Browsers without `ImageDecoder` show the first frame of animated pictures.

## Learned

- A label that holds an `output` before its slider names the output. The slider has no name then.
- A slider gets its value before attributes such as `step` when those are bound as attributes, and rounds it to the wrong step. They are bound as properties.
- Chrome writes PNG and JPEG from a canvas only while the page is idle, and gives up waiting after seconds. A worker writes them at once.
- SVG that is painted from a `blob:` address makes a canvas unreadable when it holds HTML. A `data:` address does not.
