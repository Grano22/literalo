// The product of the screenshots: a made-up weather app for sailors.
import { randomUUID } from "node:crypto";
import { project } from "../tests/server.mjs";

const record = (kind, parent, title, data = {}, more = {}) => ({
  ...{ id: randomUUID(), kind, parent, revision: 0, title, data },
  ...more,
});
export const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="256" height="256"><rect width="96" height="96" rx="22" fill="#0b5f73"/><circle cx="62" cy="34" r="13" fill="#ffc857"/><path d="M26 58a15 15 0 0 1 4-29 19 19 0 0 1 36 5 12 12 0 0 1 4 24z" fill="#fff"/><path d="M18 72q8-8 15 0t15 0 15 0 15 0" fill="none" stroke="#7fd8d4" stroke-width="5" stroke-linecap="round"/></svg>`;

export const nimbus = {
  ...project("Nimbus"),
  data: {
    Description:
      "Weather for sailors. Nimbus turns forecasts into one answer: go, wait or turn back.",
    Category: "Navigation",
    Type: "Open source",
    License: "Apache-2.0",
    Tags: "weather, maps, offline, sailing",
    Alpha: "2026-04-14",
    Beta: "2026-09-01",
    Stable: "2027-03-15",
  },
  styleGuide: [
    { type: "Primary color", color: "#0b5f73" },
    { type: "Secondary color", color: "#7fd8d4" },
    { type: "Brand color", color: "#ffc857" },
  ],
};
const more = [
  [
    "Harbor",
    "Berths, fees and opening hours of small harbors.",
    ["Travel", "SaaS", "booking, maps"],
  ],
  [
    "Tidekit",
    "A library that calculates tides without a network.",
    ["Library", "Open source", "tides, offline"],
  ],
].map(([title, Description, [Category, Type, Tags]]) => ({
  ...project(title),
  data: { Description, Category, Type, Tags },
}));

const feature = (title, Description, State, Version, Tags) =>
  record("Feature", nimbus.id, title, {
    ...{ Description, State, Version, Tags },
    Availability: "Always",
  });
const [answer, offline, alerts, share] = [
  feature(
    "Go or no-go answer",
    "One clear answer for the next six hours, with the reason below it.",
    ...["Stable", "1.4", "forecast, core"],
  ),
  feature(
    "Offline charts",
    "Charts and the last forecast stay on the device, far from any network.",
    ...["Stable", "1.3", "maps, offline"],
  ),
  feature(
    "Storm alerts",
    "A warning at least 30 minutes before a front arrives.",
    ...["Experimental", "1.5", "alerts, forecast"],
  ),
  feature(
    "Shared logbook",
    "The whole crew writes one logbook, also without a connection.",
    ...["Experimental", "1.6", "crew, sync"],
  ),
];
const ticket = (title, Status, Feature, Assignee, From, To, Tags) =>
  record("Ticket", nimbus.id, title, {
    ...{ Status, Feature: Feature.id, Assignee, From, To, Tags },
  });
export const tickets = [
  ticket(
    ...["Ask which data source stays free", "Draft", alerts, "Maya Lind"],
    ...["2027-01-04", "2027-01-06", "research"],
  ),
  ticket(
    ...["Translate wind terms", "Draft", answer, "Noor Aziz"],
    ...["2027-01-11", "2027-01-13", "i18n"],
  ),
  ticket(
    ...["Merge logbook entries of two devices", "In Study", share, "Jon Reyes"],
    ...["2027-01-05", "2027-01-12", "sync"],
  ),
  ticket(
    ...["Alert sound that wakes the skipper", "Prepared", alerts, "Noor Aziz"],
    ...["2027-01-07", "2027-01-09", "alerts, ui"],
  ),
  ticket(
    ...["Draw storm fronts on the chart", "Developing", alerts, "Claude Code"],
    ...["2026-12-28", "2027-01-05", "maps"],
  ),
  ticket(
    ...["Explain the answer in one line", "Developing", answer, "Maya Lind"],
    ...["2026-12-29", "2027-01-04", "forecast"],
  ),
  ticket(
    ...["Download charts by region", "Developed", offline, "Jon Reyes"],
    ...["2026-12-14", "2026-12-23", "offline"],
  ),
];
const main = tickets[4];
main.data["Acceptance criteria"] =
  "- [x] Given a front within 60 km, the chart shows it as a line with its direction.\n- [x] It moves with the time slider.\n- [ ] Without a network, the last known front is shown in grey.";
main.data["Comprehensive description"] =
  "Skippers see the rain, but not where it goes. The front is drawn on the chart, so the way out is visible at a glance.";
main.data.Plan =
  "1. Read fronts from the forecast\n2. Draw them below the ship\n3. Test with the storm of 12 May";
const thread = (title, type, Description) =>
  record("Discussion", nimbus.id, title, {
    ...{ "Thread type": type, Description },
  });
const talks = [
  thread(
    ...["Should alerts work without the app open?", "Feature proposal"],
    "Most crews keep the phone below deck. **An alert that nobody hears is no alert.**\n\n- Push needs a network\n- A local alarm works everywhere",
  ),
  thread(
    ...["Move charts from raster to vector tiles", "Migration consideration"],
    "| | Raster | Vector |\n| --- | --- | --- |\n| Size of the Baltic Sea | 1.9 GB | 240 MB |\n| Night mode | second set | a style |\n| Old phones | fine | slow |",
  ),
  thread(
    ...["Which models forecast squalls well?", "Technology research"],
    "Compare the models for the North Sea over the last two summers.",
  ),
];
const comment = (parent, title) => record("Comment", parent.id, title);
export const records = [
  ...[nimbus, ...more, answer, offline, alerts, share, ...tickets, ...talks],
  comment(main, "The line is drawn. Grey for old fronts comes next."),
  comment(
    talks[0],
    "A local alarm first. We can plan it from the last forecast.",
  ),
];

// The board
const note = (id, x, y, text, fill) => ({
  ...{ id, z: id, type: "note", x, y, width: 150, height: 150, text, fill },
});
const frame = (id, x, y, width, height, text) => ({
  ...{ id, z: id, type: "frame", x, y, width, height, text },
});
const icon = (id, x, y, name, text, tile) => ({
  ...{ id, z: id, type: "icon", x, y, width: 72, height: 72, icon: name },
  ...(tile && { tile }),
  ...{ text, size: 15 },
});
const link = (id, from, to, text, dash) => ({
  ...{ id, z: id, type: "link", color: "#476360", stroke: 2, route: "elbow" },
  ...{ heads: [false, true], text, dash },
  from: { x: 0, y: 0, piece: from },
  to: { x: 0, y: 0, piece: to },
});
const words = (id, x, y, text, size, color = "#17302a", width = 420) => ({
  ...{ id, z: id, type: "text", x, y, width, height: size * 1.4, text, size },
  ...{ color, bold: true },
});
const card = (id, x, y, text, body, status, assignee, fill) => ({
  ...{ id, z: id, type: "card", kind: "task", x, y, width: 270, height: 190 },
  ...{ text, body, status, assignee, fill, color: "#bccdc7", stroke: 1.5 },
});
const topic = (id, parent, text, extra = {}) => ({
  ...{ id, ...(parent && { parent }), text, ...extra },
});
const [yellow, green, blue, pink] = [
  "#fff1a1",
  "#c9efd2",
  "#cfe6fb",
  "#fbd3e2",
];
export const board = [
  frame(1, 0, 0, 900, 520, "1 · What sailors told us"),
  words(2, 40, 28, "What sailors told us", 30),
  note(3, 40, 100, "I check three apps and still guess", yellow),
  note(4, 210, 100, "No signal behind the island", blue),
  note(5, 380, 100, "Just tell me: go or stay?", yellow),
  note(6, 550, 100, "Alarms at 3 am must be right", pink),
  note(7, 720, 100, "My crew needs to see it too", green),
  note(8, 40, 290, "Night mode, please", blue),
  note(9, 210, 290, "Charts are too big to download", blue),
  note(10, 380, 290, "Why does it say no?", yellow),
  note(11, 550, 290, "It warned me too late in May", pink),
  note(12, 720, 290, "A logbook I don't have to type", green),
  frame(20, 960, 0, 900, 520, "2 · How it works"),
  words(21, 1000, 28, "How it works", 30),
  icon(22, 1010, 210, "lucide:satellite", "Forecast", "#0b5f73"),
  icon(23, 1210, 210, "lucide:workflow", "Rules", "#7a4fd1"),
  icon(24, 1430, 110, "lucide:database", "On the device", "#d1782a"),
  icon(25, 1430, 330, "lucide:bell-ring", "Alarm", "#c23b5e"),
  icon(26, 1690, 210, "lucide:sailboat", "Skipper", "#0b7a55"),
  link(27, 22, 23, "every hour"),
  link(28, 23, 24),
  link(29, 23, 25, undefined, "dashed"),
  link(30, 24, 26, "go or no-go"),
  link(31, 25, 26),
  frame(40, 0, 580, 900, 520, "3 · Plan"),
  {
    ...{ id: 41, z: 41, type: "mind", x: 50, y: 625, width: 800, height: 430 },
    ...{ structure: "right", theme: "meadow", scale: 1.3 },
    topics: [
      topic(1, 0, "Nimbus 1.5"),
      topic(2, 1, "Storm alerts"),
      topic(3, 2, "Fronts on the chart"),
      topic(4, 2, "Alarm without a network"),
      topic(5, 2, "Test with the May storm"),
      topic(6, 1, "Clear answer"),
      topic(7, 6, "Reason in one line"),
      topic(8, 6, "Wind terms in 6 languages"),
      topic(9, 1, "Crew"),
      topic(10, 9, "Shared logbook"),
      topic(11, 9, "Who is on watch"),
    ],
  },
  frame(60, 960, 580, 900, 520, "4 · Next steps"),
  words(61, 1000, 608, "Next steps", 30),
  card(
    ...[62, 1000, 680, "Draw storm fronts", "Line, direction and time slider."],
    ...["Developing", "Claude Code", "#ffffff"],
  ),
  card(
    ...[63, 1290, 680, "Alarm sound", "It must wake the skipper."],
    ...["Prepared", "Noor Aziz", "#ffffff"],
  ),
  card(
    ...[64, 1580, 680, "Merge logbooks", "Two devices, one truth."],
    ...["In Study", "Jon Reyes", "#ffffff"],
  ),
  {
    ...{ id: 65, z: 65, type: "table", x: 1000, y: 900, width: 850 },
    ...{ height: 160, size: 16, head: true, round: true, tint: "#0b5f73" },
    ...{ headLook: "solid", banded: "even", lines: "rows" },
    columns: [{ width: 250 }, { width: 200 }, { width: 200 }, { width: 200 }],
    rows: [
      ["Risk", "Chance", "Damage", "Owner"],
      ["Alert comes too late", "Medium", "High", "Noor Aziz"],
      ["Charts fill the phone", "High", "Low", "Jon Reyes"],
    ].map((cells) => ({ cells })),
  },
].map((piece) => JSON.parse(JSON.stringify(piece)));
