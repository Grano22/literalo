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
  "model/gltf-binary",
  "model/gltf+json",
  "model/obj",
  "model/vnd.fbx",
  "model/stl",
  "model/ply",
  "model/3mf",
  "model/vnd.collada+xml",
  "model/vnd.usdz+zip",
  "model/x-3ds",
  /** A model together with the files it needs. */
  "model/x-zip",
] as const;
export const isModel = (type = "") => type.startsWith("model/");
/** Pictures of pixels. Vector pictures are read as a whole and stay small. */
export const isPhoto = (type = "") => /^image\/(?!svg)/.test(type);
/** Files that may be larger than `maxAssetSize`. Then they are kept in parts. */
export const isLarge = (type = "") =>
  isModel(type) || isPhoto(type) || type === "application/pdf";
/** The most bytes of a file. */
export const mostBytes = (type = "") =>
  isModel(type) ? maxModelSize : isLarge(type) ? maxPhotoSize : maxAssetSize;
export type AssetFormat = (typeof assetFormats)[number];
export const maxAssetSize = 2 * 1024 * 1024;
export const maxArchiveSize = 20 * 1024 * 1024;
export const maxArchiveFiles = 100;
export const maxModelSize = 100 * 1024 * 1024;
export const maxPhotoSize = 50 * 1024 * 1024;
/** Large files travel and are stored in parts of this size. */
export const partSize = 4 * 1024 * 1024;
export const partsOf = (size: number) => Math.ceil(size / partSize);
export const isArchive = (bytes: Uint8Array) =>
  bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

/** The endings of 3D files, and what they are. */
export const modelEndings: Record<string, AssetFormat> = {
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
  obj: "model/obj",
  fbx: "model/vnd.fbx",
  stl: "model/stl",
  ply: "model/ply",
  "3mf": "model/3mf",
  dae: "model/vnd.collada+xml",
  usdz: "model/vnd.usdz+zip",
  "3ds": "model/x-3ds",
};
export const endingOf = (name: string) =>
  name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
/** Whether the content can be what the ending of a 3D file promises. */
export function modelType(
  name: string,
  bytes: Uint8Array,
): AssetFormat | undefined {
  const start = String.fromCharCode(...bytes.subarray(0, 1024));
  if (start.startsWith("glTF")) return "model/gltf-binary";
  const ending = endingOf(name);
  const type = Object.hasOwn(modelEndings, ending)
    ? modelEndings[ending]
    : undefined;
  if (!type) return;
  const fits = {
    glb: false,
    gltf: /^\s*\{/.test(start),
    obj:
      !start.includes("\0") &&
      /^\s*(#|v|vn|vt|o|g|s|f|mtllib|usemtl)\b/m.test(start),
    fbx: start.startsWith("Kaydara FBX") || /^\s*;\s*FBX/.test(start),
    // A binary one has 80 free bytes, a count and 50 bytes for each triangle.
    stl:
      /^\s*solid\b/.test(start) ||
      (bytes.length >= 84 &&
        new DataView(bytes.buffer, bytes.byteOffset).getUint32(80, true) * 50 +
          84 <=
          bytes.length),
    ply: /^ply\r?\n/.test(start),
    "3mf": isArchive(bytes),
    dae: start.includes("<COLLADA"),
    usdz: isArchive(bytes),
    "3ds": start.startsWith("MM"),
  }[ending];
  return fits ? type : undefined;
}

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
/** Reads the type from the content, because names and headers may lie. */
export function assetType(
  name: string,
  bytes: Uint8Array,
): AssetFormat | undefined {
  const model = modelType(name, bytes);
  if (model) return model;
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
  Decisions: ["Decision record"],
  Other: ["Threat model", "Mind map", "Custom"],
} as const;
/** Why something is built as it is, next to the diagrams that show how. */
export const decisionType = "Decision record";
export const isDecision = (data: Record<string, string>) =>
  data["Diagram type"] === decisionType;
export type DiagramType =
  (typeof diagramGroups)[keyof typeof diagramGroups][number];
