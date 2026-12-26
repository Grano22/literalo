// Pictures made by hand, with exactly the metadata that a test expects.
import { crc32, deflateSync } from "node:zlib";

const u16 = (x) => Buffer.from([x >> 8, x & 255]);
const u32 = (x) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(x);
  return bytes;
};
const text = (x) => Buffer.from(x, "latin1");

/** EXIF: `[tag, type, value]`, where fractions are pairs. */
export function exif({ image = [], photo = [], gps = [] }) {
  const lists = [image, photo, gps].map((x) => [...x]);
  if (photo.length) lists[0].push([0x8769, 4, 0]);
  if (gps.length) lists[0].push([0x8825, 4, 0]);
  lists.forEach((list) => list.sort(([a], [b]) => a - b));
  const starts = [];
  let end = 8;
  for (const list of lists) {
    starts.push(end);
    if (list.length) end += 6 + list.length * 12;
  }
  const far = [];
  const out = [text("MM\0*"), u32(8)];
  for (const list of lists.filter((x) => x.length)) {
    out.push(u16(list.length));
    for (const [tag, type, value] of list) {
      const all = [value].flat();
      let count = all.length;
      let data;
      if (tag === 0x8769) data = u32(starts[1]);
      else if (tag === 0x8825) data = u32(starts[2]);
      else if (type === 2) {
        data = text(value + "\0");
        count = data.length;
      } else if (type === 3) data = Buffer.concat(all.map(u16));
      else if (type === 5) {
        data = Buffer.concat(all.map(u32));
        count /= 2;
      } else data = Buffer.concat(all.map(u32));
      out.push(u16(tag), u16(type), u32(count));
      if (data.length <= 4)
        out.push(Buffer.concat([data, Buffer.alloc(4)]).subarray(0, 4));
      else {
        out.push(u32(end));
        far.push(data);
        end += data.length;
      }
    }
    out.push(u32(0));
  }
  return Buffer.concat([...out, ...far]);
}
/** What a camera writes, taken at the Vistula in Warsaw. */
export const shot = exif({
  image: [
    [0x010f, 2, "Literalo"],
    [0x0110, 2, "Test 1"],
    [0x0112, 3, 6],
    [0x011a, 5, [300, 1]],
    [0x0128, 3, 2],
    [0x8298, 2, "Ada"],
  ],
  photo: [
    [0x829a, 5, [1, 250]],
    [0x829d, 5, [28, 10]],
    [0x8827, 3, 200],
    [0x9003, 2, "2026:05:04 13:14:15"],
    [0x920a, 5, [35, 1]],
  ],
  gps: [
    [1, 2, "N"],
    [2, 5, [52, 1, 14, 1, 24, 1]],
    [3, 2, "W"],
    [4, 5, [21, 1, 2, 1, 6, 1]],
    [6, 5, [1005, 10]],
  ],
});
export const xmp = `<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmp:Rating="4"><dc:subject><rdf:Bag><rdf:li>river</rdf:li><rdf:li>bridge</rdf:li></rdf:Bag></dc:subject></rdf:Description></rdf:RDF></x:xmpmeta>`;

/** One part of a JPEG file. */
export const segment = (marker, ...parts) => {
  const body = Buffer.concat(parts.map((x) => Buffer.from(x)));
  return Buffer.concat([
    ...[Buffer.from([0xff, marker]), u16(body.length + 2), body],
  ]);
};
/** Puts parts right after the beginning of a JPEG file. */
export const withParts = (jpeg, ...parts) =>
  Buffer.concat([jpeg.subarray(0, 2), ...parts, jpeg.subarray(2)]);
export const exifPart = (data) => segment(0xe1, text("Exif\0\0"), data);
export const xmpPart = segment(
  0xe1,
  text("http://ns.adobe.com/xap/1.0/\0"),
  Buffer.from(xmp),
);
/** Only what comes before the pixels. */
export function jpeg({ width, height, channels = 3, across = 2, down = 2 }) {
  const each = Array.from({ length: channels }, (_, i) => [
    ...[i + 1, i ? 0x11 : (across << 4) | down, +!!i],
  ]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xdb, [0], Buffer.alloc(64, 16)),
    segment(0xc0, [8], u16(height), u16(width), [channels], each.flat()),
    segment(0xda, [channels]),
  ]);
}

const chunk = (kind, body) => {
  const all = Buffer.concat([text(kind), Buffer.from(body)]);
  return Buffer.concat([u32(body.length), all, u32(crc32(all))]);
};
/** `rows` are bytes of each line. Kind 0 is gray, 2 RGB, 3 indexed, 6 RGBA. */
export function png({ width, height, kind = 2, bits = 8, rows, more = [] }) {
  const lines = rows.map((row) => Buffer.from([0, ...row]));
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk(
      "IHDR",
      Buffer.concat([
        u32(width),
        u32(height),
        Buffer.from([bits, kind, 0, 0, 0]),
      ]),
    ),
    ...more.map(([name, body]) => chunk(name, Buffer.from(body))),
    chunk("IDAT", deflateSync(Buffer.concat(lines))),
    chunk("IEND", []),
  ]);
}
/** Frames of one color, two by two pixels. `times` are hundredths. */
export function gif(times) {
  const palette = [255, 0, 0, 0, 0, 255];
  return Buffer.from([
    ...[...text("GIF89a"), 2, 0, 2, 0, 0x80, 0, 0, ...palette],
    ...[0x21, 0xff, 11, ...text("NETSCAPE2.0"), 3, 1, 0, 0, 0],
    ...times.flatMap((time, i) => [
      ...[0x21, 0xf9, 4, 4, time, 0, 0, 0],
      ...[0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0],
      // Clear, four pixels and the end, with three bits each.
      ...[2, 3, ...packed([4, i % 2, i % 2, i % 2, i % 2, 5]), 0],
    ]),
    0x3b,
  ]);
}
/** Codes for LZW: three bits each, and four after the table has eight. */
function packed(codes) {
  let [value, at] = [0, 0];
  codes.forEach((code, i) => {
    value |= code << at;
    at += i < 4 ? 3 : 4;
  });
  return [value & 255, (value >> 8) & 255, (value >> 16) & 255];
}
/** A lossless WebP without pixels. */
export function webp({ width, height }) {
  const size = Buffer.alloc(4);
  size.writeUInt32LE((width - 1) | ((height - 1) << 14));
  const body = Buffer.concat([Buffer.from([0x2f]), size, Buffer.alloc(1)]);
  const part = Buffer.concat([text("VP8L"), u32le(body.length), body]);
  return Buffer.concat([
    ...[text("RIFF"), u32le(part.length + 4), text("WEBP"), part],
  ]);
}
const u32le = (x) => Buffer.from(u32(x)).reverse();
