/** Files that belong to a product. Each keeps its license and origin. */
export const assetFormats = [
  "image/avif",
  "image/webp",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/svg+xml",
  "application/pdf",
  "text/plain",
  "font/woff2",
  "font/ttf",
  "font/otf",
] as const;
export type AssetFormat = (typeof assetFormats)[number];
export const maxAssetSize = 2 * 1024 * 1024;
export const maxArchiveSize = 20 * 1024 * 1024;
export const maxArchiveFiles = 100;

const signatures: [AssetFormat, number, string][] = [
  ["image/png", 0, "\x89PNG\r\n\x1a\n"],
  ["image/jpeg", 0, "\xff\xd8\xff"],
  ["image/gif", 0, "GIF8"],
  ["image/webp", 8, "WEBP"],
  ["image/avif", 4, "ftypavi"],
  ["application/pdf", 0, "%PDF-"],
  ["font/woff2", 0, "wOF2"],
  ["font/otf", 0, "OTTO"],
  ["font/ttf", 0, "\0\x01\0\0"],
];
/** Diagrams are often kept as the text they are drawn from. */
export const textEndings = [
  "txt",
  "md",
  "csv",
  "mmd",
  "mermaid",
  "puml",
  "plantuml",
  "dsl",
  "drawio",
  "excalidraw",
];
/** The ending of a text file, which tells what kind of source it is. */
export function textEnding(name: string) {
  const ending = name.split(".").pop()!.toLowerCase();
  return textEndings.includes(ending) ? ending : undefined;
}
export const isArchive = (bytes: Uint8Array) =>
  bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

/** Reads the type from the content, because names and headers may lie. */
export function assetType(
  name: string,
  bytes: Uint8Array,
): AssetFormat | undefined {
  const start = String.fromCharCode(...bytes.subarray(0, 32));
  for (const [type, at, text] of signatures)
    if (start.startsWith(text, at)) return type;
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return;
  }
  if (text.includes("\0")) return;
  const prolog =
    /^\s*(<\?xml[^>]*>\s*)?((<!--[\s\S]*?-->|<!DOCTYPE svg[^>[]*(\[[^\]]*\])?>)\s*)*<svg[\s/>]/;
  if (prolog.test(text)) return "image/svg+xml";
  return text.trim() && textEnding(name) ? "text/plain" : undefined;
}

/** Suggestions. Any other license can be typed. */
export const licenses = [
  "Own work",
  "Public domain",
  "CC0 1.0",
  "CC BY 4.0",
  "CC BY-SA 4.0",
  "CC BY-ND 4.0",
  "CC BY-NC 4.0",
  "CC BY-NC-SA 4.0",
  "MIT",
  "Apache-2.0",
  "OFL-1.1",
  "Commercial license",
  "All rights reserved",
] as const;
/** What is missing before someone can rely on the license. */
export function licenseGap(
  data: Record<string, string>,
): "License" | "Author" | "" {
  if (!data.License) return "License";
  return /^CC BY/i.test(data.License) && !data.Author ? "Author" : "";
}

/** Diagrams that explain how a product is built, by what they show. */
export const diagramGroups = {
  Design: ["High-level design", "Low-level design"],
  "C4 model": [
    "C4 System landscape",
    "C4 System context",
    "C4 Container",
    "C4 Component",
    "C4 Code",
    "C4 Dynamic",
    "C4 Deployment",
  ],
  Behavior: ["Use case", "Sequence", "Activity", "State", "Business process"],
  Data: ["Entity relationship", "Class", "Data flow"],
  Infrastructure: ["Deployment", "Network", "Cloud infrastructure"],
  Other: ["Threat model", "Mind map", "Custom"],
} as const;
export type DiagramType =
  (typeof diagramGroups)[keyof typeof diagramGroups][number];
