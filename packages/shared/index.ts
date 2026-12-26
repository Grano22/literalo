import { oc } from "@orpc/contract";
import { z } from "zod";

export const statuses = [
  "Draft",
  "In Study",
  "Prepared",
  "Developing",
  "Developed",
  "Testing",
  "Review",
  "Merged",
  "Released",
  "Archived",
] as const;
export const fields = {
  Project: [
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
  ],
  Ticket: [
    "Status",
    "Readiness",
    "Shipped",
    "Acceptance criteria",
    "Comprehensive description",
    "Plan",
    "Usage",
    "Platform/Compatibility",
    "Tradeoffs",
  ],
  Discussion: ["Description"],
  Comment: [],
};
export type Kind = keyof typeof fields;
export const choices: Record<string, readonly string[]> = {
  Status: statuses,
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
const item = z
  .object({
    file: z
      .object({
        name: z.string().min(1).max(255),
        type: z.enum(formats),
        content: z.string().max(700000).base64(),
      })
      .optional(),
    id: z.uuid(),
    kind: z.enum(["Project", "Feature", "Ticket", "Discussion", "Comment"]),
    parent: z.uuid().nullable(),
    source: z.uuid().optional(),
    title: z.string().trim().min(1).max(2000),
    data: z.record(z.string(), z.string().max(12000)),
    revision: z.number().int().nonnegative(),
  })
  .refine(
    (x) =>
      (x.kind === "Project") === (x.parent === null) &&
      (!x.source || x.kind === "Ticket") &&
      (x.kind !== "Ticket" || !!x.data.Status) &&
      Object.entries(x.data).every(
        ([k, v]) =>
          (fields[x.kind] as string[]).includes(k) &&
          (!choices[k] || choices[k].includes(v)) &&
          (k !== "Availability" ||
            v.split(", ").every((a) => availability.includes(a))),
      ),
  );
export type Item = z.infer<typeof item>;
export const contract = {
  list: oc.output(
    z.object({ items: z.array(item), current: z.uuid().nullable() }),
  ),
  save: oc
    .input(z.object({ key: z.uuid(), item }))
    .output(z.enum(["saved", "conflict", "pending"])),
};
