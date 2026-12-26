export const examples: Record<string, string> = {
  Description: "What does it do, and who is it for?",
  Category: "e.g. Developer tools",
  License: "e.g. MIT or proprietary",
  Alpha: "1.2.0-alpha.1",
  Beta: "1.2.0-beta.2",
  Stable: "1.1.0",
  LTS: "1.0.4",
  "Style guide": "Primary #086658 · Accent #F4B942 · Typeface Inter",
  Locations: "One path or repository URL per line",
  Version: "e.g. 2.0.0",
  Since: "e.g. 1.4.0",
  "Release planned": "e.g. 2.1.0",
  "Mentioned in": "Ticket IDs, separated by commas",
  "Developed in": "Implementation ticket ID",
  "Development status": "e.g. In development",
  Shipped: "Release tag, e.g. v1.2.0",
  "Acceptance criteria": "What must be true before this ticket is done?",
  "Comprehensive description": "Describe the problem and expected behavior…",
  Plan: "Outline the steps to implement and test the change…",
  Usage: "Describe usage limits or restrictions…",
  "Platform/Compatibility": "Supported browsers, devices or versions…",
  Tradeoffs: "What alternatives did you consider?",
};

const icons = [
  "M4 5h16v14H4z M4 10h16 M10 10v9",
  "M12 3 3 8l9 5 9-5z M3 12l9 5 9-5 M3 16l9 5 9-5",
  "M12 3v18M3 12h18 M6 6l12 12M6 18 18 6",
  "M3 12 12 3h8v8l-9 9z M16 7h.1",
  "M12 2 3 6v6q0 6 9 10 9-4 9-10V6z M8 12l3 3 5-6",
];
const statusIcons: Record<string, string> = {
  Draft: "M4 20l5-1L21 7l-4-4L5 15z M14 6l4 4",
  "In Study": "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  Prepared: "M6 3h12v18H6z M9 9h6 M9 14h4",
  Developing: "M7 7l-5 5 5 5 M17 7l5 5-5 5 M14 4l-4 16",
  Developed: "M4 12l5 5L20 6",
  Testing: "M8 3h8 M10 3v7L4 20h16l-6-10V3 M8 14h8",
  Review: "M2 12Q12 -3 22 12 12 27 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  Merged: "M6 3v12q0 5 5 5h7 M18 3v17 M14 7l4-4 4 4",
  Released: "M5 21V3 M5 4h15l-4 5 4 5H5",
  Archived: "M3 4h18v5H3z M5 9v11h14V9 M10 13h4",
};
export function optionIcon(value: string, index: number) {
  return statusIcons[value] ?? icons[index % icons.length];
}
