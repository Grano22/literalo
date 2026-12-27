export const topicHint = $localize`What is this about, and what should be decided?`;
export const examples: Record<string, string> = {
  Description: $localize`What does it do, and who is it for?`,
  "Asset description": $localize`What does it show, and where is it used?`,
  Assignee: $localize`Who works on it`,
  "Ticket owner": $localize`Who answers for it`,
  Author: $localize`Person or company to name`,
  Source: $localize`Address or place it comes from`,
  Category: $localize`e.g. Developer tools`,
  License: $localize`e.g. MIT or proprietary`,
  Alpha: $localize`e.g. 1.2.0-alpha.1`,
  Beta: $localize`e.g. 1.2.0-beta.2`,
  Stable: $localize`e.g. 1.1.0`,
  LTS: $localize`e.g. 1.0.4`,
  Locations: $localize`One path or repository URL per line`,
  Version: $localize`e.g. 2.0.0`,
  Since: $localize`e.g. 1.4.0`,
  "Release planned": $localize`e.g. 2.1.0`,
  "Mentioned in": $localize`Ticket IDs, separated by commas`,
  "Developed in": $localize`Implementation ticket ID`,
  "Development status": $localize`e.g. In development`,
  "Last change": $localize`e.g. 3f2a9c1`,
  Shipped: $localize`Release tag, e.g. v1.2.0`,
  "Acceptance criteria": $localize`What must be true before this ticket is done?`,
  "Comprehensive description": $localize`Describe the problem and expected behavior…`,
  Plan: $localize`Outline the steps to implement and test the change…`,
  Usage: $localize`Describe usage limits or restrictions…`,
  "Platform/Compatibility": $localize`Supported browsers, devices or versions…`,
  Tradeoffs: $localize`What alternatives did you consider?`,
};

const icons = [
  "M4 5h16v14H4z M4 10h16 M10 10v9",
  "M12 3 3 8l9 5 9-5z M3 12l9 5 9-5 M3 16l9 5 9-5",
  "M12 3v18M3 12h18 M6 6l12 12M6 18 18 6",
  "M3 12 12 3h8v8l-9 9z M16 7h.1",
  "M12 2 3 6v6q0 6 9 10 9-4 9-10V6z M8 12l3 3 5-6",
];
const valueIcons: Record<string, string> = {
  Draft: "M4 20l5-1L21 7l-4-4L5 15z M14 6l4 4",
  "In Study": "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  Prepared: "M6 3h12v18H6z M9 9h6 M9 14h4",
  Developing: "M7 7l-5 5 5 5 M17 7l5 5-5 5 M14 4l-4 16",
  Developed: "M4 12l5 5L20 6",
  Testing: "M8 3h8 M10 3v7L4 20h16l-6-10V3 M8 14h8",
  Review: "M2 12Q12 -3 22 12 12 27 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  Merged: "M6 3v12q0 5 5 5h7 M18 3v17 M14 7l4-4 4 4",
  Released: "M5 21V3 M5 4h15l-4 5 4 5H5",
  General: "M4 5h16v11h-9l-5 4v-4H4z",
  "Feature proposal":
    "M9 18h6 M10 21h4 M9 15c0-1.4-.5-2.2-1.4-3.1a6 6 0 1 1 8.8 0c-.9.9-1.4 1.7-1.4 3.1z",
  Issue: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7.5v5.5 M12 16.4v.1",
  "Migration consideration": "M4 8h15l-4-4 M20 16H5l4 4",
  "Market analysis": "M4 4v16h16 M8.5 16v-4 M12.5 16V8 M16.5 16v-6",
  "Technology research":
    "M5 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M13 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M8 11v9 M16 14V4 M11 8h5",
  Archived: "M3 4h18v5H3z M5 9v11h14V9 M10 13h4",
  Abandoned: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M10 9v6 M14 9v6",
  Canceled: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M9 9l6 6 M15 9l-6 6",
};
export function optionIcon(value: string, index: number) {
  return valueIcons[value] ?? icons[index % icons.length];
}
