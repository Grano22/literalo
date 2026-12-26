import type { AssetFormat } from "../../../../packages/shared/files";
import {
  decode,
  placeOf,
  readExif,
  shown,
  type Exif,
  type Place,
} from "./exif";
import { readIptc, readProfile, type Profile } from "./profile";

export type Mode = "gray" | "indexed" | "rgb" | "ycc" | "cmyk";
export type Group = { name: string; fields: [name: string, value: string][] };
/** What the file of a picture tells about it, without looking at its pixels. */
export type Report = {
  width: number;
  height: number;
  mode?: Mode;
  /** Bits for each channel, or for each pixel when colors are indexed. */
  bits?: number;
  alpha?: boolean;
  sampling?: string;
  /** Comes in steps while it loads: progressive JPEG or interlaced PNG, GIF. */
  steps?: boolean;
  lossless?: boolean;
  /** An estimate, because the file does not say it. */
  quality?: number;
  /** Pixels for each inch. */
  density?: number;
  palette?: string[];
  frames?: number;
  /** Milliseconds of all frames. */
  duration?: number;
  /** Zero is without an end. */
  loops?: number;
  profile?: Profile;
  exif?: Exif;
  place?: Place;
  xmp?: string;
  groups: Group[];
};
type Found = Partial<Omit<Report, "groups">> & {
  extra: Record<string, Record<string, string>>;
};

const hex = (bytes: Uint8Array) =>
  "#" + [...bytes].map((x) => x.toString(16).padStart(2, "0")).join("");
const colorsOf = (bytes: Uint8Array) =>
  Array.from({ length: Math.min(256, Math.floor(bytes.length / 3)) }, (_, i) =>
    hex(bytes.subarray(i * 3, i * 3 + 3)),
  );
const viewOf = (x: Uint8Array) =>
  new DataView(x.buffer, x.byteOffset, x.byteLength);
const ascii = (x: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...x.subarray(at, at + length));
/** Unpacks text and profiles. None is ever this long, but bombs are. */
async function inflate(bytes: Uint8Array, most = 4 << 20) {
  const stream = new Blob([bytes.slice()])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (const reader = stream.getReader(); ;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) {
      void reader.cancel().catch(() => {});
      throw Error("Too long");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

/** Sum of the usual table for brightness, at quality 50. */
const usualTable = 3685;
function jpeg(bytes: Uint8Array, found: Found) {
  const view = viewOf(bytes);
  const profile: Uint8Array[] = [];
  for (let at = 2; at + 4 <= bytes.length;) {
    if (bytes[at] !== 0xff) break;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at++;
      continue;
    }
    // The pixels begin, and nothing about them follows.
    if (marker === 0xda || marker === 0xd9) break;
    const length = view.getUint16(at + 2);
    const part = bytes.subarray(at + 4, at + 2 + length);
    const starts = (text: string) => ascii(part, 0, text.length) === text;
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      found.bits = part[0];
      found.height = view.getUint16(at + 5);
      found.width = view.getUint16(at + 7);
      found.steps = [0xc2, 0xc6, 0xca, 0xce].includes(marker);
      const count = part[5];
      found.mode = count === 1 ? "gray" : count === 4 ? "cmyk" : "ycc";
      if (count === 3) {
        const [x, y] = [part[7] >> 4, part[7] & 15];
        const [u, v] = [part[10] >> 4, part[10] & 15];
        const across = x / (u || 1);
        found.sampling =
          across === 1
            ? y === (v || 1)
              ? "4:4:4"
              : "4:4:0"
            : across === 4
              ? "4:1:1"
              : y === (v || 1)
                ? "4:2:2"
                : "4:2:0";
      }
    } else if (
      marker === 0xdb &&
      !(part[0] & 15) &&
      found.quality === undefined
    ) {
      const wide = part[0] >> 4;
      let sum = 0;
      for (let i = 0; i < 64; i++)
        sum += wide ? (part[1 + i * 2] << 8) | part[2 + i * 2] : part[1 + i];
      const scale = (sum * 100) / usualTable;
      const quality = scale <= 100 ? (200 - scale) / 2 : 5000 / scale;
      if (quality > 0) found.quality = Math.min(100, Math.round(quality));
    } else if (marker === 0xe0 && starts("JFIF\0")) {
      const [unit, x] = [part[7], view.getUint16(at + 4 + 8)];
      if (unit && x > 1) found.density = unit === 2 ? x * 2.54 : x;
    } else if (marker === 0xe1 && starts("Exif\0\0")) {
      found.exif ??= readExif(part.subarray(6));
    } else if (marker === 0xe1 && starts("http://ns.adobe.com/xap/1.0/\0")) {
      found.xmp ??= decode(part.subarray(29));
    } else if (marker === 0xe2 && starts("ICC_PROFILE\0")) {
      profile[part[12]] = part.subarray(14);
    } else if (marker === 0xed && starts("Photoshop 3.0\0")) {
      found.extra["IPTC"] = readIptc(part.subarray(14));
    } else if (marker === 0xee && starts("Adobe") && part[11] === 0) {
      // Without this conversion three channels are red, green and blue.
      found.extra["JPEG"] = { ColorTransform: "0" };
    } else if (marker === 0xfe) {
      found.extra["JPEG"] = { ...found.extra["JPEG"], Comment: decode(part) };
    }
    at += 2 + length;
  }
  if (found.mode === "ycc" && found.extra["JPEG"]?.["ColorTransform"])
    found.mode = "rgb";
  const parts = profile.filter(Boolean);
  if (parts.length) {
    const all = new Uint8Array(parts.reduce((sum, x) => sum + x.length, 0));
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.length;
    }
    found.profile = readProfile(all);
  }
}

async function png(bytes: Uint8Array, found: Found) {
  const view = viewOf(bytes);
  const text: Record<string, string> = (found.extra["PNG"] = {});
  found.lossless = true;
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const kind = ascii(bytes, at + 4, 4);
    const part = bytes.subarray(at + 8, at + 8 + length);
    const start = at + 8;
    at += 12 + length;
    const named = () => {
      const end = part.indexOf(0);
      return [decode(part.subarray(0, end)), part.subarray(end + 1)] as const;
    };
    // One damaged part does not hide the others.
    try {
      if (kind === "IHDR") {
        found.width = view.getUint32(start);
        found.height = view.getUint32(start + 4);
        const type = part[9];
        found.bits = part[8];
        found.mode = type === 3 ? "indexed" : type & 2 ? "rgb" : "gray";
        found.alpha = !!(type & 4);
        found.steps = part[12] === 1;
      } else if (kind === "PLTE") found.palette = colorsOf(part);
      else if (kind === "tRNS") found.alpha = true;
      else if (kind === "gAMA")
        text["Gamma"] = String(+(100_000 / view.getUint32(start)).toFixed(3));
      else if (kind === "sRGB") text["sRGB"] = String(part[0]);
      else if (kind === "pHYs") {
        if (part[8] === 1) found.density = view.getUint32(start) * 0.0254;
      } else if (kind === "tIME")
        text["ModifyDate"] =
          `${view.getUint16(start)}-` +
          [part[2], part[3]].map((x) => String(x).padStart(2, "0")).join("-") +
          " " +
          [...part.subarray(4, 7)]
            .map((x) => String(x).padStart(2, "0"))
            .join(":");
      else if (kind === "eXIf") found.exif = readExif(part);
      else if (kind === "iCCP")
        found.profile = readProfile(await inflate(named()[1].subarray(1)));
      else if (kind === "acTL") {
        found.frames = view.getUint32(start);
        found.loops = view.getUint32(start + 4);
        found.duration = 0;
      } else if (kind === "fcTL") {
        const [up, down] = [
          view.getUint16(start + 20),
          view.getUint16(start + 22),
        ];
        found.duration = (found.duration ?? 0) + (up / (down || 100)) * 1000;
      } else if (kind === "tEXt") {
        const [name, rest] = named();
        text[name] = new TextDecoder("latin1").decode(rest);
      } else if (kind === "zTXt") {
        const [name, rest] = named();
        text[name] = decode(await inflate(rest.subarray(1)));
      } else if (kind === "iTXt") {
        const [name, rest] = named();
        const language = rest.indexOf(0, 2);
        const body = rest.subarray(rest.indexOf(0, language + 1) + 1);
        const value = decode(rest[0] ? await inflate(body) : body);
        if (name === "XML:com.adobe.xmp") found.xmp = value;
        else text[name] = value;
      } else if (kind === "IEND") break;
    } catch {}
  }
}

function gif(bytes: Uint8Array, found: Found) {
  const view = viewOf(bytes);
  found.width = view.getUint16(6, true);
  found.height = view.getUint16(8, true);
  found.mode = "indexed";
  found.lossless = true;
  const flags = bytes[10];
  found.bits = (flags & 7) + 1;
  let at = 13;
  if (flags & 0x80) {
    const size = 3 << found.bits;
    found.palette = colorsOf(bytes.subarray(at, at + size));
    at += size;
  }
  let [frames, duration] = [0, 0];
  const comments: string[] = [];
  /** Data comes in pieces of up to 255 bytes, until an empty one. */
  const pieces = () => {
    const all: Uint8Array[] = [];
    while (at < bytes.length && bytes[at]) {
      all.push(bytes.subarray(at + 1, at + 1 + bytes[at]));
      at += 1 + bytes[at];
    }
    at++;
    return all;
  };
  while (at < bytes.length) {
    const kind = bytes[at++];
    if (kind === 0x21) {
      const label = bytes[at++];
      const all = pieces();
      if (label === 0xf9 && all[0]?.length >= 4) {
        if (all[0][0] & 1) found.alpha = true;
        // Browsers play very short frames in a tenth of a second.
        const time = (all[0][1] | (all[0][2] << 8)) * 10;
        duration += time < 20 ? 100 : time;
      } else if (label === 0xfe) comments.push(...all.map(decode));
      else if (
        label === 0xff &&
        ascii(all[0] ?? new Uint8Array(), 0, 8) === "NETSCAPE"
      )
        found.loops = all[1][1] | (all[1][2] << 8);
    } else if (kind === 0x2c && at + 9 <= bytes.length) {
      frames++;
      const own = bytes[at + 8];
      if (own & 0x40) found.steps = true;
      at += 9 + (own & 0x80 ? 3 << ((own & 7) + 1) : 0) + 1;
      pieces();
    } else break;
  }
  found.extra["GIF"] = {
    Version: ascii(bytes, 0, 6),
    ...(comments.length && { Comment: comments.join("") }),
  };
  if (frames > 1) Object.assign(found, { frames, duration });
}

function webp(bytes: Uint8Array, found: Found) {
  const view = viewOf(bytes);
  found.mode = "rgb";
  found.bits = 8;
  let [frames, duration, wide] = [0, 0, false];
  const three = (at: number) =>
    view.getUint16(at, true) | (view.getUint8(at + 2) << 16);
  for (let at = 12; at + 8 <= bytes.length;) {
    const kind = ascii(bytes, at, 4);
    const length = view.getUint32(at + 4, true);
    const start = at + 8;
    const part = bytes.subarray(start, start + length);
    if (kind === "VP8X") {
      wide = true;
      found.alpha = !!(part[0] & 0x10);
      found.width = three(start + 4) + 1;
      found.height = three(start + 7) + 1;
    } else if (kind === "VP8 ") {
      found.lossless = false;
      found.sampling = "4:2:0";
      if (!wide) {
        found.width = view.getUint16(start + 6, true) & 0x3fff;
        found.height = view.getUint16(start + 8, true) & 0x3fff;
      }
    } else if (kind === "VP8L") {
      found.lossless = true;
      const all = view.getUint32(start + 1, true);
      if (!wide) {
        found.width = (all & 0x3fff) + 1;
        found.height = ((all >>> 14) & 0x3fff) + 1;
        found.alpha = !!((all >>> 28) & 1);
      }
    } else if (kind === "ANIM") found.loops = view.getUint16(start + 4, true);
    else if (kind === "ANMF") {
      frames++;
      duration += three(start + 12);
    } else if (kind === "ICCP") found.profile = readProfile(part);
    else if (kind === "EXIF")
      // Some write the beginning that JPEG has.
      found.exif = readExif(
        ascii(part, 0, 4) === "Exif" ? part.subarray(6) : part,
      );
    else if (kind === "XMP ") found.xmp = decode(part);
    at = start + length + (length & 1);
  }
  if (frames > 1) Object.assign(found, { frames, duration });
}

type Box = { kind: string; start: number; end: number };
function avif(bytes: Uint8Array, found: Found) {
  const view = viewOf(bytes);
  found.mode = "rgb";
  function boxes(from: number, to: number) {
    const all: Box[] = [];
    for (let at = from; at + 8 <= to;) {
      let size = view.getUint32(at);
      let head = 8;
      if (size === 1) {
        size = Number(view.getBigUint64(at + 8));
        head = 16;
      } else if (size === 0) size = to - at;
      if (size < head) break;
      const end = Math.min(at + size, to);
      all.push({ kind: ascii(bytes, at + 4, 4), start: at + head, end });
      at += size;
    }
    return all;
  }
  const inside = (all: Box[], kind: string) => all.find((x) => x.kind === kind);
  const top = boxes(0, bytes.length);
  const meta = inside(top, "meta");
  if (!meta) return;
  const parts = boxes(meta.start + 4, meta.end);

  // Names of the items: the picture itself, EXIF and XMP.
  const items = new Map<number, string>();
  const list = inside(parts, "iinf");
  if (list) {
    const version = bytes[list.start];
    for (const { kind, start } of boxes(
      list.start + (version ? 8 : 6),
      list.end,
    )) {
      if (kind !== "infe" || bytes[start] < 2) continue;
      const long = bytes[start] > 2;
      const id = long ? view.getUint32(start + 4) : view.getUint16(start + 4);
      items.set(id, ascii(bytes, start + (long ? 10 : 8), 4));
    }
  }
  const where = inside(parts, "iloc");
  const data = inside(parts, "idat");
  if (where) {
    const version = bytes[where.start];
    let at = where.start + 4;
    const sizes = view.getUint16(at);
    at += 2;
    const read = (size: number) => {
      const value =
        size === 8
          ? Number(view.getBigUint64(at))
          : size === 4
            ? view.getUint32(at)
            : size === 2
              ? view.getUint16(at)
              : 0;
      at += size;
      return value;
    };
    const [offset, length, base, index] = [12, 8, 4, 0].map(
      (x) => (sizes >> x) & 15,
    );
    const count = read(version < 2 ? 2 : 4);
    for (let i = 0; i < Math.min(count, 1000); i++) {
      const id = read(version < 2 ? 2 : 4);
      const inData = version && (read(2) & 15) === 1;
      read(2);
      const from = read(base) + (inData && data ? data.start : 0);
      const extents = read(2);
      for (let j = 0; j < extents; j++) {
        if (version) read(index);
        const start = from + read(offset);
        const part = bytes.subarray(start, start + read(length));
        const kind = items.get(id);
        // The first number says how far the real beginning is.
        if (kind === "Exif" && part.length > 4)
          found.exif = readExif(part.subarray(4 + viewOf(part).getUint32(0)));
        else if (kind === "mime") {
          const text = decode(part);
          if (text.includes("adobe:ns:meta") || text.includes("rdf:RDF"))
            found.xmp = text;
        }
      }
    }
  }
  const more = inside(parts, "iprp");
  const own = more && inside(boxes(more.start, more.end), "ipco");
  for (const { kind, start, end } of own ? boxes(own.start, own.end) : []) {
    // Small pictures for transparency or tiles have sizes of their own.
    if (kind === "ispe" && view.getUint32(start + 4) > (found.width ?? 0)) {
      found.width = view.getUint32(start + 4);
      found.height = view.getUint32(start + 8);
    } else if (kind === "av1C" && !found.bits) {
      const flags = bytes[start + 2];
      found.bits = flags & 0x40 ? (flags & 0x20 ? 12 : 10) : 8;
      if (flags & 0x10) found.mode = "gray";
      else
        found.sampling = flags & 8 ? (flags & 4 ? "4:2:0" : "4:2:2") : "4:4:4";
    } else if (kind === "colr" && /^(prof|rICC)$/.test(ascii(bytes, start, 4)))
      found.profile = readProfile(bytes.subarray(start + 4, end));
    else if (
      kind === "auxC" &&
      ascii(bytes, start + 4, end - start - 4).includes("alpha")
    )
      found.alpha = true;
  }
}

/** Reads all of it. What is damaged is left out, and the rest is shown. */
export async function inspect(
  bytes: Uint8Array,
  type: AssetFormat | string,
): Promise<Report> {
  const found: Found = { extra: {} };
  try {
    if (type === "image/jpeg") jpeg(bytes, found);
    else if (type === "image/png") await png(bytes, found);
    else if (type === "image/gif") gif(bytes, found);
    else if (type === "image/webp") webp(bytes, found);
    else if (type === "image/avif") avif(bytes, found);
  } catch {}
  const { extra, ...rest } = found;
  const { exif, profile } = rest;
  const group = (name: string, all: Record<string, string>): Group => ({
    name,
    fields: Object.entries(all).filter(([, value]) => value),
  });
  const written = (all: Exif[keyof Exif]) =>
    Object.fromEntries(
      Object.entries(all).map(([name, value]) => [name, shown(name, value)]),
    );
  if (exif && !rest.density) {
    const { XResolution: x, ResolutionUnit: unit } = exif.image;
    if (typeof x === "number" && x > 1 && isFinite(x) && unit !== 1)
      rest.density = unit === 3 ? x * 2.54 : x;
  }
  return {
    width: 0,
    height: 0,
    ...rest,
    ...(exif && { place: placeOf(exif) }),
    groups: [
      ...(exif
        ? [
            group("EXIF", { ...written(exif.image), ...written(exif.photo) }),
            group("GPS", written(exif.gps)),
          ]
        : []),
      ...Object.entries(extra).map(([name, all]) => group(name, all)),
      ...(profile ? [group("ICC", profile.fields)] : []),
    ].filter((x) => x.fields.length),
  };
}
