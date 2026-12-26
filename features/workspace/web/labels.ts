import { choices, type Item, type Kind } from "../../../packages/shared";

// Stored values stay in English. Only their display text is translated.
const text: Record<string, string> = {
  Owner: $localize`Owner`,
  Description: $localize`Description`,
  Category: $localize`Category`,
  Type: $localize`Type`,
  License: $localize`License`,
  Tags: $localize`Tags`,
  Alpha: $localize`Alpha`,
  Beta: $localize`Beta`,
  Stable: $localize`Stable`,
  LTS: $localize`LTS`,
  Logo: $localize`Logo`,
  Pictures: $localize`Pictures`,
  "Style guide": $localize`Style guide`,
  "Brand book": $localize`Brand book`,
  Locations: $localize`Locations`,
  Version: $localize`Version`,
  Since: $localize`Since`,
  "Release planned": $localize`Release planned`,
  "Mentioned in": $localize`Mentioned in`,
  "Developed in": $localize`Developed in`,
  "Development status": $localize`Development status`,
  Availability: $localize`Availability`,
  State: $localize`State`,
  "Last change": $localize`Last change`,
  Feature: $localize`Feature`,
  Status: $localize`Status`,
  "Thread type": $localize`Thread type`,
  General: $localize`General`,
  "Feature proposal": $localize`Feature proposal`,
  Issue: $localize`Issue`,
  "Migration consideration": $localize`Migration consideration`,
  "Market analysis": $localize`Market analysis`,
  "Technology research": $localize`Technology research`,
  Readiness: $localize`Readiness`,
  Shipped: $localize`Shipped`,
  "Acceptance criteria": $localize`Acceptance criteria`,
  "Comprehensive description": $localize`Comprehensive description`,
  Plan: $localize`Plan`,
  Usage: $localize`Usage`,
  "Platform/Compatibility": $localize`Platform/Compatibility`,
  Tradeoffs: $localize`Tradeoffs`,
  Draft: $localize`Draft`,
  "In Study": $localize`In Study`,
  Prepared: $localize`Prepared`,
  Developing: $localize`Developing`,
  Developed: $localize`Developed`,
  Testing: $localize`Testing`,
  Review: $localize`Review`,
  Merged: $localize`Merged`,
  Released: $localize`Released`,
  Archived: $localize`Archived`,
  Experimental: $localize`Experimental`,
  "Open source": $localize`Open source`,
  "Proprietary internal tool": $localize`Proprietary internal tool`,
  SaaS: $localize`SaaS`,
  "Paid app": $localize`Paid app`,
  "PoC ready": $localize`PoC ready`,
  "MVP ready": $localize`MVP ready`,
  "Spike ready": $localize`Spike ready`,
  MMP: $localize`MMP`,
  MLP: $localize`MLP`,
  "Prototype ready": $localize`Prototype ready`,
  "Fully baked": $localize`Fully baked`,
  Always: $localize`Always`,
  Toggleable: $localize`Toggleable`,
  Restricted: $localize`Restricted`,
  "A/B Tests": $localize`A/B Tests`,
  "Primary color": $localize`Primary color`,
  "Secondary color": $localize`Secondary color`,
  "Brand color": $localize`Brand color`,
  "Text font": $localize`Text font`,
};
export const label = (value: string) => text[value] ?? value;
export function display(field: string, value: string) {
  if (choices[field]) return label(value);
  return field === "Availability"
    ? value.split(", ").map(label).join(", ")
    : value;
}

export const pages = [
  $localize`Projects`,
  $localize`Project Portfolio`,
  $localize`Features`,
  $localize`Tickets`,
  $localize`Discussions`,
];
export const emptyPages = [
  $localize`No projects yet`,
  $localize`No project portfolio yet`,
  $localize`No features yet`,
  $localize`No tickets yet`,
  $localize`No discussions yet`,
];
export const newKind: Record<Kind, string> = {
  Project: $localize`New Project`,
  Feature: $localize`New Feature`,
  Ticket: $localize`New Ticket`,
  Discussion: $localize`New Discussion`,
  Comment: $localize`New Comment`,
};
export const editKind: Record<Kind, string> = {
  Project: $localize`Edit Project`,
  Feature: $localize`Edit Feature`,
  Ticket: $localize`Edit Ticket`,
  Discussion: $localize`Edit Discussion`,
  Comment: $localize`Edit Comment`,
};
export const nameHints: Record<Kind, string> = {
  Project: $localize`Enter a project name`,
  Feature: $localize`Enter a feature name`,
  Ticket: $localize`Enter a ticket name`,
  Discussion: $localize`Enter a discussion name`,
  Comment: $localize`Write a reply…`,
};
export function fileStorage(file: NonNullable<Item["file"]>) {
  if (!file.blob) return $localize`● Internal`;
  return file.content ? $localize`◉ Both` : $localize`○ External`;
}
// Interpolated i18n attributes are missing from the rendered page in Angular
// 22.3, so accessible names with values are composed here.
export const spoken = {
  status: (title: string) => $localize`Status of ${title}:title:`,
  remove: (name: string) => $localize`Remove ${name}:name:`,
  download: (name: string) => $localize`Download ${name}:name:`,
  view: (name: string) => $localize`View ${name}:name:`,
  disconnect: (name: string) => $localize`Disconnect ${name}:name:`,
  copy: (name: string) => $localize`Copy ${name}:name:`,
  removeTag: (tag: string) => $localize`Remove tag ${tag}:tag:`,
  styleEntry: (position: number) =>
    $localize`Style entry ${position}:position:`,
  picker: (color: string) => $localize`${color}:color: picker`,
  hex: (color: string) => $localize`${color}:color: hex`,
};
