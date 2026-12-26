import { decode } from "./exif";

export type Profile = { name: string; space: string; fields: Fields };
type Fields = Record<string, string>;
const four = (view: DataView, at: number) =>
  String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));

/** The color profile of the ICC, which says what the numbers of colors mean. */
export function readProfile(bytes: Uint8Array): Profile | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 132 || four(view, 36) !== "acsp") return;
  const text = (tag: string) => {
    const count = Math.min(view.getUint32(128), 100);
    for (let i = 0; i < count; i++) {
      const entry = 132 + i * 12;
      if (four(view, entry) !== tag) continue;
      const at = view.getUint32(entry + 4);
      const kind = four(view, at);
      if (kind === "desc") {
        const length = view.getUint32(at + 8);
        return decode(bytes.subarray(at + 12, at + 11 + length));
      }
      if (kind === "text")
        return decode(
          bytes.subarray(at + 8, at + view.getUint32(entry + 8)),
        ).replace(/\0+$/, "");
      if (kind !== "mluc") return "";
      const [length, start] = [
        view.getUint32(at + 20),
        view.getUint32(at + 24),
      ];
      return new TextDecoder("utf-16be").decode(
        bytes.subarray(at + start, at + start + length),
      );
    }
    return "";
  };
  const space = four(view, 16).trim();
  const kinds: Fields = {
    ...{ mntr: "Display", scnr: "Input", prtr: "Output", spac: "ColorSpace" },
  };
  const intents = ["Perceptual", "Relative", "Saturation", "Absolute"];
  const fields: Fields = {
    ProfileDescription: text("desc"),
    ProfileVersion: `${view.getUint8(8)}.${view.getUint8(9) >> 4}`,
    ProfileClass: kinds[four(view, 12)] ?? four(view, 12),
    ColorSpaceData: space,
    ProfileConnectionSpace: four(view, 20).trim(),
    RenderingIntent: intents[view.getUint32(64)] ?? "",
    ProfileCopyright: text("cprt"),
  };
  return { name: fields["ProfileDescription"], space, fields };
}

const datasets: Record<number, string> = {
  ...{ 5: "ObjectName", 15: "Category", 25: "Keywords" },
  ...{ 40: "SpecialInstructions", 55: "DateCreated", 60: "TimeCreated" },
  ...{ 65: "OriginatingProgram", 80: "By-line", 85: "By-lineTitle" },
  ...{ 90: "City", 92: "Sub-location", 95: "Province-State" },
  ...{ 101: "Country", 103: "TransmissionReference", 105: "Headline" },
  ...{ 110: "Credit", 115: "Source", 116: "CopyrightNotice" },
  ...{ 118: "Contact", 120: "Caption-Abstract", 122: "Writer-Editor" },
};
/** Fields of the press, which Photoshop keeps between its own data. */
export function readIptc(bytes: Uint8Array) {
  const found: Fields = {};
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0; at + 12 <= bytes.length && four(view, at) === "8BIM";) {
    const id = view.getUint16(at + 4);
    // The name takes an even number of bytes with its length.
    const start = at + 6 + ((view.getUint8(at + 6) + 2) & ~1);
    const size = view.getUint32(start);
    if (id === 0x0404) {
      const end = Math.min(start + 4 + size, bytes.length);
      for (let i = start + 4; i + 5 <= end && bytes[i] === 0x1c;) {
        const [record, set] = [bytes[i + 1], bytes[i + 2]];
        const length = view.getUint16(i + 3);
        const name = record === 2 && datasets[set];
        if (name) {
          const text = decode(bytes.subarray(i + 5, i + 5 + length));
          found[name] = found[name] ? found[name] + ", " + text : text;
        }
        i += 5 + length;
      }
    }
    at = start + 4 + ((size + 1) & ~1);
  }
  return found;
}
