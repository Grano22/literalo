import { z } from "zod";
import { mindFields } from "./mind";
import { tableFields } from "./table";

// What a board holds, for the page that draws it and for agents that read it.

/** Only web pages. Other addresses could run scripts. */
export function isAddress(text: string) {
  const url = URL.parse(text);
  return !!url && /^https?:$/.test(url.protocol) && !!url.hostname;
}
/** Paths only use the absolute commands M, L, Q, C and Z. */
export const pathPattern = /^M[MLQCZ\d .-]*$/;
/** A set and a name, such as lucide:server. */
export const iconPattern = /^[a-z-]{1,20}:[a-z0-9-]{1,80}$/;
export const cardKinds = ["custom", "feature", "task", "story"] as const;
export type CardKind = (typeof cardKinds)[number];
export const cardColors = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
] as const;
export type CardColor = (typeof cardColors)[number];
export type Label = { text: string; color: CardColor };

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const spot = z.number().min(-1e6).max(1e6);
const length = z.number().min(1).max(1e6);
const words = z.string().max(5000);
const path = z.string().max(200_000).regex(pathPattern);
const size = z.number().min(2).max(2000);
const tag = z.string().min(1).max(60);
const name = z.string().min(1).max(120);
const labels = z
  .array(z.strictObject({ text: tag, color: z.enum(cardColors) }))
  .max(20);
const base = {
  id: z.number().int().min(1),
  /** The order. Higher ones cover lower ones. */
  z: z.number(),
  group: z.number().int().optional(),
  locked: z.literal(true).optional(),
};
const box = {
  ...base,
  x: spot,
  y: spot,
  width: length,
  height: length,
  angle: z.number().min(-360).max(360).optional(),
  /** The web page it leads to. */
  href: z.string().max(2000).refine(isAddress).optional(),
  /** What people sort objects by. */
  labels: labels.optional(),
  /** Who put it on the board, and whether that is shown. */
  author: name.optional(),
  signed: z.literal(true).optional(),
};
const line = {
  color,
  stroke: z.number().min(0.5).max(100),
  dash: z.enum(["dashed", "dotted"]).optional(),
};
/** Without a width there is no border. */
const border = {
  color: color.optional(),
  stroke: line.stroke.optional(),
  dash: line.dash,
};
/** How the text of a piece is set. Unknown fonts show as the usual one. */
const letters = {
  font: z.string().max(40).optional(),
  bold: z.literal(true).optional(),
  italic: z.literal(true).optional(),
  align: z.enum(["left", "center", "right"]).optional(),
};
/** Without a color of its own, text is dark or white by what it lies on. */
const letterColor = color.optional();
/** Where text is in its box, from top to bottom. Usually in the middle. */
const vertical = z.enum(["top", "middle", "bottom"]).optional();
/** The words that belong to a picture. */
const caption = {
  text: words.optional(),
  size: size.optional(),
  ...letters,
  letterColor,
  /** The color behind the words. */
  ribbon: color.optional(),
  /** The caption is above the picture, not below. */
  above: z.literal(true).optional(),
  /** The words are kept, but not shown. */
  bare: z.literal(true).optional(),
};
const end = z.strictObject({
  x: spot,
  y: spot,
  /** The piece it is attached to. The point is used when that is gone. */
  piece: z.number().int().optional(),
  /** Top, right, bottom or left. Without it the best place is used. */
  side: z.number().int().min(0).max(3).optional(),
});
const piece = z.discriminatedUnion("type", [
  z.strictObject({
    ...box,
    ...line,
    type: z.literal("shape"),
    /** The figure it is shown as. Without it the drawing itself is shown. */
    figure: z.string().max(100).optional(),
    /** What the hand drew. It stays, so a correction can always change. */
    ink: path.optional(),
    fill: color.optional(),
    /** Drawn with the highlighter. */
    soft: z.literal(true).optional(),
    text: words.optional(),
    size,
    ...letters,
    letterColor,
    vertical,
  }),
  z.strictObject({
    ...box,
    ...border,
    type: z.literal("note"),
    fill: color,
    text: words.optional(),
    /** Without it the text gets as large as the note allows. */
    size: size.optional(),
    ...letters,
    letterColor,
    vertical,
  }),
  z.strictObject({
    ...box,
    type: z.literal("pad"),
    fill: color,
    /** The text of the top note, and those of the next ones. */
    text: words.optional(),
    notes: z.array(words).max(500),
    /** Gives empty notes when there are no more texts. */
    endless: z.literal(true).optional(),
    size: size.optional(),
    ...letters,
    letterColor,
    vertical,
  }),
  z.strictObject({
    ...box,
    type: z.literal("text"),
    text: words,
    size,
    ...letters,
    color,
    /** The width was chosen, so the text wraps. */
    fixed: z.literal(true).optional(),
  }),
  z.strictObject({
    ...box,
    type: z.literal("icon"),
    icon: z.string().regex(iconPattern),
    /** Only icons of one color take it. */
    color: color.optional(),
    /** A colored square behind the icon, which is white then. */
    tile: color.optional(),
    ...caption,
  }),
  z.strictObject({
    ...box,
    type: z.literal("image"),
    /** The asset that holds the picture. */
    asset: z.uuid(),
    ...caption,
  }),
  z.strictObject({
    ...box,
    type: z.literal("pdf"),
    /** The asset that holds the document, and the page that is shown. */
    asset: z.uuid(),
    page: z.number().int().min(1),
    pages: z.number().int().min(1),
    ...caption,
  }),
  z.strictObject({
    ...box,
    type: z.literal("ui"),
    /** A component of the library. */
    component: z.string().max(40),
    /** One line for each part. */
    text: words.optional(),
    color: color.optional(),
    dark: z.literal(true).optional(),
  }),
  z.strictObject({
    ...box,
    ...border,
    type: z.literal("card"),
    kind: z.enum(cardKinds),
    fill: color,
    /** The title. */
    text: words.optional(),
    body: words.optional(),
    status: z.string().max(100).optional(),
    tags: z.array(tag).max(30).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    assignee: name.optional(),
    owner: name.optional(),
    /** The ticket or feature it stands for. */
    record: z.uuid().optional(),
  }),
  z.strictObject({
    ...box,
    ...mindFields(z.string().max(2000).refine(isAddress)),
    type: z.literal("mind"),
    text: z.undefined().optional(),
  }),
  z.strictObject({
    ...box,
    ...border,
    ...tableFields,
    type: z.literal("table"),
    text: z.undefined().optional(),
    size,
    ...letters,
    letterColor,
    vertical,
  }),
  z.strictObject({
    ...box,
    type: z.literal("frame"),
    text: words.optional(),
    /** Drawn around a cluster, so the next clustering replaces it. */
    cluster: z.literal(true).optional(),
    /** Its place in a presentation. Without it the place on the board counts. */
    slide: z.number().int().min(0).max(1e6).optional(),
    /** Presentations leave it out. */
    skip: z.literal(true).optional(),
  }),
  z.strictObject({
    ...base,
    ...line,
    type: z.literal("link"),
    from: end,
    to: end,
    route: z.enum(["straight", "curved", "elbow"]),
    heads: z.tuple([z.boolean(), z.boolean()]),
    text: words.optional(),
    /** The drawing, laid along a line from zero to 1000. */
    ink: path.optional(),
  }),
]);
export const pieceTypes = piece.options.map((x) => x.shape.type.value);
export const board = z.array(piece).max(20_000);
export type Piece = z.infer<typeof piece>;
export type Of<T extends Piece["type"]> = Extract<Piece, { type: T }>;
export type Boxed = Exclude<Piece, { type: "link" }>;
export type End = Of<"link">["from"];

export const boardFile = z.strictObject({
  version: z.literal(2),
  format: z.string().max(100).optional(),
  region: z
    .strictObject({
      x: z.number(),
      y: z.number(),
      scale: z.number().min(0.01).max(10_000),
    })
    .optional(),
  pieces: board,
});
const unescape = (text: string) =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
/** What an SVG file keeps for the designer, or nothing in other files. */
export function keptIn(svg: string): unknown {
  const [, kept] =
    /<metadata id="literalo-drawing">([^<]*)<\/metadata>/.exec(svg) ?? [];
  return kept ? JSON.parse(unescape(kept)) : undefined;
}
