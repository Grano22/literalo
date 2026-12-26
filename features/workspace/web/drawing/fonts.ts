export type Font = {
  /** The name of the family, which files keep. */
  id: string;
  file: string;
  kind: "cursive" | "sans-serif" | "serif" | "monospace";
  /** Whether it has bold letters of its own. Others are thickened. */
  bold: boolean;
};
export const fonts: Font[] = [
  { id: "Caveat", file: "caveat", kind: "cursive", bold: true },
  { id: "Kalam", file: "kalam", kind: "cursive", bold: true },
  { id: "Patrick Hand", file: "patrick-hand", kind: "cursive", bold: false },
  { id: "Indie Flower", file: "indie-flower", kind: "cursive", bold: false },
  { id: "Shantell Sans", file: "shantell-sans", kind: "cursive", bold: true },
  { id: "Pangolin", file: "pangolin", kind: "cursive", bold: false },
  { id: "Mali", file: "mali", kind: "cursive", bold: true },
  { id: "Inter", file: "inter", kind: "sans-serif", bold: true },
  { id: "Lora", file: "lora", kind: "serif", bold: true },
  {
    id: "JetBrains Mono",
    file: "jetbrains-mono",
    kind: "monospace",
    bold: true,
  },
];
export const fontOf = (id?: string) => fonts.find((x) => x.id === id);
export const system = "system-ui, sans-serif";
export function familyOf(id?: string) {
  const font = fontOf(id);
  return font ? `'${font.id}', ${font.kind}` : system;
}

/** Each font comes in two parts, and most texts need only the first. */
const parts = {
  latin:
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  "latin-ext":
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
};
type Part = keyof typeof parts;
const further = /[\u0100-\u02ff\u1d00-\u1eff\u20a0-\u20ab\u20ad-\u20c0]/;

const files = new Map<string, Promise<ArrayBuffer>>();
function read({ file }: Font, part: Part, weight: number) {
  const address = `/library/fonts/${file}-${part}-${weight}.woff2`;
  let bytes = files.get(address);
  if (!bytes) {
    bytes = fetch(address).then((response) => {
      if (!response.ok) throw Error(address);
      return response.arrayBuffer();
    });
    // The next use tries again.
    bytes.catch(() => files.delete(address));
    files.set(address, bytes);
  }
  return bytes;
}
const weightOf = (font: Font, bold?: boolean) =>
  bold && font.bold ? 700 : 400;

const listeners = new Set<(id: string) => void>();
/** Tells when a font can be used, because texts measured before are wrong. */
export function onFont(listener: (id: string) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
const loaded = new Map<string, Promise<void>>();
/** Without a page, as in tests, there is nothing to load. */
export function loadFont(id?: string, bold?: boolean): Promise<void> {
  const font = fontOf(id);
  if (!font || typeof document === "undefined") return Promise.resolve();
  const weight = weightOf(font, bold);
  const key = font.id + weight;
  let wait = loaded.get(key);
  if (!wait) {
    wait = Promise.all(
      (Object.keys(parts) as Part[]).map(async (part) => {
        const face = new FontFace(font.id, await read(font, part, weight), {
          weight: String(weight),
          unicodeRange: parts[part],
        });
        document.fonts.add(await face.load());
      }),
    ).then(() => listeners.forEach((listener) => listener(font.id)));
    // The text stays readable in another font.
    wait = wait.catch(() => void loaded.delete(key));
    loaded.set(key, wait);
  }
  return wait;
}

function base64(bytes: ArrayBuffer) {
  let text = "";
  const all = new Uint8Array(bytes);
  for (let i = 0; i < all.length; i += 0x8000)
    text += String.fromCharCode(...all.subarray(i, i + 0x8000));
  return btoa(text);
}
export type Used = { font?: string; bold?: boolean; text: string };
/** Rules that carry the fonts inside a file, so it looks the same anywhere. */
export async function fontRules(used: Used[]) {
  const rules = new Map<string, Promise<string>>();
  for (const { font: id, bold, text } of used) {
    const font = fontOf(id);
    if (!font || !text) continue;
    const weight = weightOf(font, bold);
    for (const part of Object.keys(parts) as Part[]) {
      const key = [font.id, weight, part].join();
      if (rules.has(key) || (part === "latin-ext" && !further.test(text)))
        continue;
      rules.set(
        key,
        read(font, part, weight).then(
          (bytes) =>
            `@font-face{font-family:'${font.id}';font-weight:${weight};unicode-range:${parts[part]};src:url(data:font/woff2;base64,${base64(bytes)}) format('woff2')}`,
          () => "",
        ),
      );
    }
  }
  return (await Promise.all(rules.values())).join("");
}
