import { expect, test } from "bun:test";
import { deflateSync } from "node:zlib";
import {
  isPhoto,
  maxAssetSize,
  maxModelSize,
  maxPhotoSize,
  mostBytes,
} from "../packages/shared/files";
import {
  exposure,
  readExif,
  spelled,
} from "../features/workspace/web/photos/exif";
import { inspect } from "../features/workspace/web/photos/inspect";
import {
  around,
  covered,
  fitted,
  mirrored,
  moved,
  most,
  toPicture,
  toScreen,
  zoomed,
} from "../features/workspace/web/photos/view";
// prettier-ignore
import { exif, exifPart, gif, jpeg, png, segment, shot, webp, withParts, xmpPart } from "./picture-files.mjs";

const read = (bytes, type) => inspect(new Uint8Array(bytes), "image/" + type);
const group = (report, name) =>
  Object.fromEntries(report.groups.find((x) => x.name === name)?.fields ?? []);
const view = {
  ...{ x: 50, y: 20, zoom: 1, angle: 0 },
  ...{ flipX: false, flipY: false },
};
const near = (a, b) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

test("a photo tells its camera, exposure and place", async () => {
  const bytes = withParts(
    jpeg({ width: 400, height: 300 }),
    exifPart(shot),
    xmpPart,
  );
  const report = await read(bytes, "jpeg");
  expect(report).toMatchObject({ width: 400, height: 300, mode: "ycc" });
  expect(report).toMatchObject({ bits: 8, sampling: "4:2:0", density: 300 });
  expect(report.exif.image.Model).toBe("Test 1");
  expect(report.exif.photo.FNumber).toBeCloseTo(2.8);
  expect(exposure(report.exif.photo.ExposureTime)).toContain("1/250");
  expect(report.place.latitude).toBeCloseTo(52.24, 6);
  expect(report.place.longitude).toBeCloseTo(-21.035, 6);
  expect(report.place.altitude).toBeCloseTo(100.5);
  expect(spelled(report.place)).toMatch(/52° 14′ 24.*N.*21° 2′ 6.*W/);
  expect(report.xmp).toContain("bridge");
  expect(group(report, "EXIF").Make).toBe("Literalo");
});

test("places that cannot be are left out", async () => {
  for (const gps of [
    [[1, 2, "N"]],
    [
      [2, 5, [200, 1, 0, 1, 0, 1]],
      [4, 5, [21, 1, 0, 1, 0, 1]],
    ],
    [
      [2, 5, [52, 0, 0, 0, 0, 0]],
      [4, 5, [21, 0, 0, 0, 0, 0]],
    ],
  ]) {
    const bytes = withParts(
      jpeg({ width: 4, height: 4 }),
      exifPart(exif({ gps })),
    );
    expect((await read(bytes, "jpeg")).place).toBeUndefined();
  }
});

test("JPEG files tell how colors are stored", async () => {
  const of = async (options) =>
    read(jpeg({ width: 8, height: 8, ...options }), "jpeg");
  expect((await of({ channels: 1 })).mode).toBe("gray");
  expect((await of({ channels: 4 })).mode).toBe("cmyk");
  expect((await of({ across: 2, down: 1 })).sampling).toBe("4:2:2");
  expect((await of({ across: 1, down: 1 })).sampling).toBe("4:4:4");
  const plain = withParts(
    jpeg({ width: 8, height: 8 }),
    segment(0xee, Buffer.from("Adobe"), Buffer.alloc(7)),
  );
  expect((await read(plain, "jpeg")).mode).toBe("rgb");
});

test("PNG files tell palette, density and text", async () => {
  const bytes = png({
    ...{ width: 2, height: 1, kind: 3, bits: 8, rows: [[0, 1]] },
    more: [
      ["PLTE", [255, 0, 0, 0, 0, 255]],
      ["pHYs", [0, 0, 0x2e, 0x23, 0, 0, 0x2e, 0x23, 1]],
      ["tEXt", Buffer.from("Author\0Ada")],
      [
        "zTXt",
        Buffer.concat([Buffer.from("Comment\0\0"), deflateSync("Long")]),
      ],
      ["eXIf", shot],
    ],
  });
  const report = await read(bytes, "png");
  expect(report).toMatchObject({ mode: "indexed", lossless: true });
  expect(report.palette).toEqual(["#ff0000", "#0000ff"]);
  expect(Math.round(report.density)).toBe(300);
  expect(group(report, "PNG")).toMatchObject({
    Author: "Ada",
    Comment: "Long",
  });
  expect(report.place).toBeDefined();
  const gray = png({ width: 1, height: 1, kind: 0, bits: 16, rows: [[0, 9]] });
  expect(await read(gray, "png")).toMatchObject({ mode: "gray", bits: 16 });
});

test("text that unpacks to far more than it says is left out", async () => {
  const bomb = deflateSync(Buffer.alloc(30 << 20));
  const bytes = png({
    ...{ width: 1, height: 1, rows: [[1, 2, 3]] },
    more: [
      ["zTXt", Buffer.concat([Buffer.from("Bomb\0\0"), bomb])],
      ["tEXt", Buffer.from("Author\0Ada")],
    ],
  });
  expect(group(await read(bytes, "png"), "PNG")).toEqual({ Author: "Ada" });
});

test("animated pictures tell frames, time and repeats", async () => {
  const report = await read(gif([10, 25, 0]), "gif");
  // A frame without a time is played for a tenth of a second.
  expect(report).toMatchObject({ frames: 3, duration: 450, loops: 0 });
  expect(report).toMatchObject({ width: 2, height: 2, mode: "indexed" });
  expect((await read(gif([10]), "gif")).frames).toBeUndefined();
});

test("WebP files tell their size", async () => {
  const report = await read(webp({ width: 640, height: 481 }), "webp");
  expect(report).toMatchObject({ width: 640, height: 481, lossless: true });
});

test("damaged files never break the reader or keep it busy", async () => {
  const files = {
    jpeg: withParts(jpeg({ width: 8, height: 8 }), exifPart(shot), xmpPart),
    png: png({
      width: 1,
      height: 1,
      rows: [[1, 2, 3]],
      more: [["eXIf", shot]],
    }),
    gif: gif([10, 20]),
    webp: webp({ width: 9, height: 9 }),
    avif: Buffer.from(
      "\0\0\0\x18ftypavif\0\0\0\0avifmif1\0\0\0\x0cmeta\0\0\0\0",
    ),
  };
  const began = performance.now();
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (const [type, bytes] of Object.entries(files)) {
    for (let end = 0; end < bytes.length; end += 3)
      await read(bytes.subarray(0, end), type);
    for (let i = 0; i < 300; i++) {
      const broken = Buffer.from(bytes);
      for (let j = 0; j < 4; j++) broken[random(broken.length)] = random(256);
      const report = await read(broken, type);
      expect(Array.isArray(report.groups)).toBe(true);
    }
  }
  expect(performance.now() - began).toBeLessThan(5000);
  // A list that points to itself ends.
  const loop = Buffer.from(shot);
  loop.writeUInt32BE(8, loop.indexOf(Buffer.from("87690004", "hex")) + 8);
  expect(() => readExif(new Uint8Array(loop))).not.toThrow();
});

test("a place on the screen and on the picture are the same", () => {
  for (const angle of [0, 90, 33])
    for (const flipX of [false, true])
      for (const zoom of [0.25, 1, 8]) {
        const now = { ...view, angle, flipX, zoom };
        const at = { x: 13, y: -7 };
        near(toScreen(now, toPicture(now, at)), at);
        // What is under the pointer stays there.
        const closer = zoomed(now, zoom * 2, at);
        near(toPicture(closer, at), toPicture(now, at));
      }
  expect(zoomed(view, 1e9).zoom).toBe(most);
});

test("the whole picture fits, also when it is turned", () => {
  const size = { width: 100, height: 40 };
  const screen = { width: 50, height: 50 };
  expect(fitted(view, size, screen, false).zoom).toBeCloseTo(0.5);
  const turned = around(size, 90);
  expect(turned.width).toBeCloseTo(40);
  expect(turned.height).toBeCloseTo(100);
  const all = covered({ ...view, zoom: 0.5 }, screen);
  expect(all.x).toBeLessThanOrEqual(0.001);
  expect(all.width).toBeGreaterThanOrEqual(99.999);
  // It cannot be lost by moving it away.
  const far = moved(view, { x: 1e6, y: -1e6 }, size);
  expect(far.x).toBeGreaterThanOrEqual(0);
  expect(far.y).toBeLessThanOrEqual(40);
});

test("a mirror shows the other side, also of a turned picture", () => {
  for (const angle of [0, 30, 90]) {
    const now = { ...view, angle };
    const at = toScreen(now, { x: 80, y: 5 });
    near(toScreen(mirrored(now, "flipX"), { x: 80, y: 5 }), {
      ...{ x: -at.x, y: at.y },
    });
    near(toScreen(mirrored(now, "flipY"), { x: 80, y: 5 }), {
      ...{ x: at.x, y: -at.y },
    });
  }
});

test("only pictures of pixels, PDF and models may be large", () => {
  expect(isPhoto("image/jpeg")).toBe(true);
  expect(isPhoto("image/svg+xml")).toBe(false);
  expect(mostBytes("image/avif")).toBe(maxPhotoSize);
  expect(mostBytes("application/pdf")).toBe(maxPhotoSize);
  expect(mostBytes("model/stl")).toBe(maxModelSize);
  for (const type of ["image/svg+xml", "text/plain", ""])
    expect(mostBytes(type)).toBe(maxAssetSize);
});
