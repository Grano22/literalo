import { oc } from "@orpc/contract";
import { z } from "zod";
import {
  assetFormats,
  diagramGroups,
  maxAssetSize,
  maxModelSize,
} from "./files.ts";
export * from "./files.ts";

/** Addresses of the browser application. The server answers with its page. */
export const appPath =
  /^\/(settings|projects(\/[a-f0-9-]{36}(\/[a-z]+(\/[a-f0-9-]{36}|\/new)?)?)?)$/;
/** The way of a ticket from an idea to its release. */
export const stages = [
  "Draft",
  "In Study",
  "Prepared",
  "Developing",
  "Developed",
  "Testing",
  "Review",
  "Merged",
  "Released",
] as const;
/** Given up after work began, or decided against. Boards do not show them. */
export const dropped = ["Abandoned", "Canceled"] as const;
/** A ticket with one of these goes no further. */
export const closed = ["Archived", ...dropped] as const;
export const statuses = [...stages, ...closed] as const;
export const isDropped = (status: string) =>
  dropped.some((name) => name === status);
export const fields = {
  Project: [
    "Owner",
    "Description",
    "Category",
    "Type",
    "License",
    "Tags",
    "Alpha",
    "Beta",
    "Stable",
    "LTS",
    "Logo",
    "Pictures",
    "Style guide",
    "Brand book",
    "Locations",
  ],
  Feature: [
    "Description",
    "Version",
    "Category",
    "Tags",
    "Since",
    "Release planned",
    "Mentioned in",
    "Developed in",
    "Development status",
    "Availability",
    "State",
    "Last change",
  ],
  Ticket: [
    "Status",
    "Assignee",
    "Owner",
    "From",
    "To",
    "Tags",
    "Feature",
    "Readiness",
    "Shipped",
    "Acceptance criteria",
    "Comprehensive description",
    "Plan",
    "Usage",
    "Platform/Compatibility",
    "Tradeoffs",
  ],
  Discussion: ["Thread type", "Description"],
  Asset: [
    "License",
    "Author",
    "Source",
    "Origin",
    "Diagram type",
    "Custom type",
    "Description",
    "Tags",
  ],
  Comment: [],
};
export type Kind = keyof typeof fields;
/** Fields that hold a day. */
export const days = ["From", "To"];
/** Fields of tickets that name a person, a team or an agent. */
export const people = ["Assignee", "Owner"];
/** The first one is the default, also for records without a type. */
export const threadTypes = [
  "General",
  "Feature proposal",
  "Issue",
  "Migration consideration",
  "Market analysis",
  "Technology research",
] as const;
/** How an asset came to the product. */
export const origins = [
  "Upload",
  "Web address",
  "ZIP archive",
  "Illustration Designer",
] as const;
export const choices: Record<string, readonly string[]> = {
  Status: statuses,
  "Thread type": threadTypes,
  Origin: origins,
  "Diagram type": Object.values(diagramGroups).flat(),
  State: ["Stable", "Experimental"],
  Type: ["Open source", "Proprietary internal tool", "SaaS", "Paid app"],
  Readiness: [
    "PoC ready",
    "MVP ready",
    "Spike ready",
    "MMP",
    "MLP",
    "Prototype ready",
    "Fully baked",
  ],
};
export const availability = ["Always", "Toggleable", "Restricted", "A/B Tests"];
export const formats = [
  "image/avif",
  "image/webp",
  "image/png",
  "image/jpeg",
  "application/pdf",
  "text/plain",
] as const;
export const assetKeys = ["Logo", "Pictures", "Brand book"] as const;
export type AssetKey = (typeof assetKeys)[number];
export const assetKey = (name: string) => assetKeys.find((k) => k === name);
export const maxFileSize = 512 * 1024;
export const pictureLimit = 8;
export function acceptsAsset(key: AssetKey, type: string) {
  return (
    formats.some((t) => t === type) &&
    (type.startsWith("image/") ||
      (key === "Brand book" && type === "application/pdf"))
  );
}
const attachment = z.object({
  name: z.string().min(1).max(255),
  type: z.enum(assetFormats),
  content: z
    .string()
    .max(Math.ceil(maxAssetSize / 3) * 4)
    .base64(),
  blob: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  /** The bytes of a large file, which is stored in parts and not in content. */
  size: z.number().int().positive().max(maxModelSize).optional(),
});
export type Attachment = z.infer<typeof attachment>;
const byteSize = ({ content }: Attachment) =>
  (content.length * 3) / 4 -
  (content.endsWith("==") ? 2 : content.endsWith("=") ? 1 : 0);
function assetList(key: AssetKey) {
  return z
    .array(
      attachment.refine(
        (file) =>
          acceptsAsset(key, file.type) &&
          (file.content.length > 0 || !!file.blob) &&
          byteSize(file) <= maxFileSize,
      ),
    )
    .max(key === "Pictures" ? pictureLimit : 1)
    .optional();
}
export const colorRoles = [
  "Primary color",
  "Secondary color",
  "Brand color",
] as const;
export const styleTypes = [...colorRoles, "Text font"] as const;
export const hexPattern = /^#[0-9a-f]{6}$/i;
const styleEntry = z.union([
  z.object({ type: z.enum(colorRoles), color: z.string().regex(hexPattern) }),
  z.object({
    type: z.literal("Text font"),
    name: z.string().trim().min(1).max(200),
    source: z.string().trim().min(1).max(2000),
  }),
]);
export type StyleEntry = z.infer<typeof styleEntry>;
export function canRepeat(type: (typeof styleTypes)[number]) {
  return type === "Brand color" || type === "Text font";
}
const author = z.object({ id: z.string(), name: z.string() });
export type Author = z.infer<typeof author>;
/** Exactly one emoji. No pattern in the schema, because few clients know it. */
const emojiPattern = new RegExp("^\\p{RGI_Emoji}$", "v");
const emoji = z
  .string()
  .max(40)
  .refine((text) => emojiPattern.test(text), "Use one emoji, such as 👍");
export const isEmoji = (text: string) => emoji.safeParse(text).success;
const reaction = z.object({ object: z.number().int(), emoji, by: author });
/** What someone thinks of an object on a board. */
export type Reaction = z.infer<typeof reaction>;
export const reactionChange = z.object({
  /** The IDs of objects on the board. */
  objects: z.array(z.number().int().min(1)).min(1).max(500),
  emoji,
  /** Adds the own reaction, or takes it back. */
  on: z.boolean(),
});
export type ReactionChange = z.infer<typeof reactionChange>;
export const commitPattern = /^[0-9a-f]{7,64}$/i;
/** Reports wrong fields. The messages tell agents what to correct. */
function checkData(
  kind: Kind,
  data: Record<string, string>,
  problem: (message: string, ...path: string[]) => void,
) {
  for (const [key, value] of Object.entries(data)) {
    const known: string[] = fields[kind];
    if (!known.includes(key))
      problem(
        "Unknown field. Use " + (known.join(", ") || "none"),
        "data",
        key,
      );
    else if (choices[key] && !choices[key].includes(value))
      problem("Use one of " + choices[key].join(", "), "data", key);
    else if (
      key === "Availability" &&
      !value.split(", ").every((part) => availability.includes(part))
    )
      problem(
        "Use a comma-separated list of " + availability.join(", "),
        "data",
        key,
      );
    else if (key === "Last change" && !commitPattern.test(value))
      problem("Use a git commit hash of 7 to 64 characters", "data", key);
    else if (days.includes(key) && !z.iso.date().safeParse(value).success)
      problem("Use a day like 2027-05-12", "data", key);
    else if (kind === "Ticket" && people.includes(key) && value.length > 120)
      problem("Use a name of up to 120 characters", "data", key);
    else if (key === "Feature" && !z.uuid().safeParse(value).success)
      problem("Use the ID of a feature in the same project", "data", key);
  }
  if (data.From && data.To && data.To < data.From)
    problem("To must not be before From", "data", "To");
}
const historyPoint = z.object({
  id: z.uuid(),
  at: z.iso.datetime(),
  by: author.optional(),
  /** The feature was created. */
  added: z.literal(true).optional(),
  commit: z.string().optional(),
  note: z.string().optional(),
  changes: z.array(
    z.object({ field: z.string(), from: z.string(), to: z.string() }),
  ),
});
export type HistoryPoint = z.infer<typeof historyPoint>;
/** A new state of a feature. Fields that are left out stay as they are. */
export const featurePatch = z
  .object({
    data: z.record(z.string(), z.string().trim().max(12000)).default({}),
    note: z.string().trim().max(2000).default(""),
  })
  .superRefine(({ data, note }, context) => {
    const problem = (message: string, ...path: string[]) =>
      context.addIssue({ code: "custom", message, path });
    if (!note && !Object.keys(data).length)
      problem("Pass the changed fields in data, a note, or both");
    // An empty value removes the field.
    checkData(
      "Feature",
      Object.fromEntries(Object.entries(data).filter(([, value]) => value)),
      problem,
    );
  });
export type FeaturePatch = z.infer<typeof featurePatch>;
export const item = z
  .object({
    styleGuide: z
      .array(styleEntry)
      .refine((rows) =>
        rows.every(
          (row, i) =>
            canRepeat(row.type) ||
            rows.findIndex((x) => x.type === row.type) === i,
        ),
      )
      .optional(),
    storage: z.enum(["internal", "both"]).optional(),
    /** People and agents. The server sets both and ignores received values. */
    createdBy: author.optional(),
    changedBy: author.optional(),
    /** Recorded changes of a feature. Only the server adds to it. */
    history: z.array(historyPoint).optional(),
    /** On objects of a board. Only the server changes them, one by one. */
    reactions: z.array(reaction).optional(),
    /** Only the place of a deleted record is kept, so sync cannot restore it. */
    deleted: z.literal(true).optional(),
    file: attachment.optional(),
    assets: z
      .strictObject({
        Logo: assetList("Logo"),
        Pictures: assetList("Pictures"),
        "Brand book": assetList("Brand book"),
      })
      .optional(),
    id: z.uuid(),
    kind: z.enum([
      "Project",
      "Feature",
      "Ticket",
      "Discussion",
      "Asset",
      "Comment",
    ]),
    parent: z.uuid().nullable(),
    source: z.uuid().optional(),
    title: z.string().trim().min(1).max(2000),
    data: z.record(z.string(), z.string().max(12000)),
    revision: z.number().int().nonnegative(),
  })
  .superRefine((x, context) => {
    const problem = (message: string, ...path: string[]) =>
      context.addIssue({ code: "custom", message, path });
    if ((x.kind === "Project") !== (x.parent === null))
      problem(
        "Projects need parent null. Comments need the ID of a discussion or ticket, other records the ID of a project",
        "parent",
      );
    if ((x.assets || x.styleGuide) && x.kind !== "Project")
      problem("Only projects have assets and a style guide");
    if (x.kind === "Asset") {
      if (!x.deleted && !x.file?.content && !x.file?.blob)
        problem(
          "Assets need a file with name, type and base64 content",
          "file",
        );
    } else if (
      x.file &&
      (!formats.some((type) => type === x.file?.type) ||
        x.file.content.length > 700000)
    )
      problem(
        "Use a file of up to 512 KiB of type " + formats.join(", "),
        "file",
      );
    if (x.source && x.kind !== "Ticket")
      problem("Only tickets have a source", "source");
    if (x.kind === "Ticket" && !x.data.Status)
      problem("Status is required. Use " + statuses.join(", "), "data");
    checkData(x.kind, x.data, problem);
  });
export type Item = z.infer<typeof item>;
export const contract = {
  list: oc.output(
    z.object({
      items: z.array(item),
      current: z.uuid().nullable(),
      /** Whose name new records and objects get. */
      me: author,
    }),
  ),
  save: oc
    .input(z.object({ key: z.uuid(), item }))
    .output(z.enum(["saved", "conflict", "pending"])),
  /** Records a change of a feature as a point in its history. */
  patch: oc
    .input(z.object({ key: z.uuid(), id: z.uuid(), change: featurePatch }))
    .output(z.enum(["saved", "conflict", "pending"])),
  /** Adds or takes back a reaction to objects on a board. */
  react: oc
    .input(z.object({ key: z.uuid(), id: z.uuid(), change: reactionChange }))
    .output(z.enum(["saved", "conflict", "pending"])),
  /** Deletes an asset, or a project with everything in it. The name confirms it. */
  remove: oc
    .input(
      z.object({ key: z.uuid(), id: z.uuid(), name: z.string().max(2000) }),
    )
    .output(z.enum(["saved", "conflict", "pending"])),
};
