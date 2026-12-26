import type {
  LineShape,
  MindData,
  Structure,
  SymbolId,
  TopicShape,
} from "../../../../../packages/shared/mind";
import { mindMarkup } from "./markup";
import { fromText } from "./files";
import { layoutOf } from "./layout";
import { art, themeOf } from "./looks";

/** The names of everything that can be chosen for a map. */
export const structureNames: Record<Structure, string> = {
  balanced: $localize`Both sides`,
  right: $localize`To the right`,
  left: $localize`To the left`,
  brace: $localize`Braces`,
  down: $localize`Organization, down`,
  up: $localize`Organization, up`,
  tree: $localize`Tree, right`,
  treeLeft: $localize`Tree, left`,
  roadmap: $localize`Roadmap, across`,
  roadmapDown: $localize`Roadmap, down`,
  cause: $localize`Causes, right`,
  causeLeft: $localize`Causes, left`,
  table: $localize`Table`,
  grid: $localize`Grid`,
};
export const themeNames: Record<string, string> = {
  meadow: $localize`Meadow`,
  harbor: $localize`Harbor`,
  ember: $localize`Ember`,
  orchard: $localize`Orchard`,
  plum: $localize`Plum`,
  confetti: $localize`Confetti`,
  graphite: $localize`Graphite`,
  blueprint: $localize`Blueprint`,
};
export const lineNames: Record<LineShape, string> = {
  curve: $localize`Curved`,
  round: $localize`Rounded`,
  elbow: $localize`Right angles`,
  straight: $localize`Straight`,
  taper: $localize`Tapered`,
};
export const shapeNames: Record<TopicShape, string> = {
  round: $localize`Rounded`,
  pill: $localize`Pill`,
  box: $localize`Box`,
  ellipse: $localize`Ellipse`,
  diamond: $localize`Diamond`,
  hexagon: $localize`Hexagon`,
  line: $localize`On the line`,
  none: $localize`Between the lines`,
};
const red = $localize`Red`;
const green = $localize`Green`;
const blue = $localize`Blue`;
const purple = $localize`Purple`;
const flag = (color: string) => $localize`Flag, ${color}:color:`;
const star = (color: string) => $localize`Star, ${color}:color:`;
const priority = (level: number) => $localize`Priority ${level}:level:`;
export const symbolNames: Record<SymbolId, string> = {
  p1: priority(1),
  p2: priority(2),
  p3: priority(3),
  p4: priority(4),
  p5: priority(5),
  "flag-red": flag(red),
  "flag-orange": flag($localize`Orange`),
  "flag-green": flag(green),
  "flag-blue": flag(blue),
  "flag-purple": flag(purple),
  "star-yellow": star($localize`Yellow`),
  "star-red": star(red),
  "star-green": star(green),
  "star-blue": star(blue),
  "star-purple": star(purple),
  happy: $localize`Happy`,
  calm: $localize`Calm`,
  sad: $localize`Sad`,
  angry: $localize`Angry`,
  surprised: $localize`Surprised`,
  idea: $localize`Idea`,
  question: $localize`Question`,
  warning: $localize`Warning`,
  yes: $localize`Yes`,
  no: $localize`No`,
  plus: $localize`Plus`,
  minus: $localize`Minus`,
  info: $localize`Information`,
  lock: $localize`Locked`,
  clock: $localize`Time`,
  goal: $localize`Goal`,
  money: $localize`Money`,
  people: $localize`People`,
  bug: $localize`Bug`,
  "arrow-up": $localize`Up`,
  "arrow-down": $localize`Down`,
};
export const symbolArt = art;

export type Template = {
  id: string;
  name: string;
  structure: Structure;
  theme: string;
  /** Lines that are indented like the map. */
  text: string;
};
export const templates: Template[] = [
  {
    id: "blank",
    name: $localize`Empty map`,
    structure: "balanced",
    theme: "meadow",
    text: $localize`Central topic
  Main topic 1
  Main topic 2
  Main topic 3
  Main topic 4`,
  },
  {
    id: "ideas",
    name: $localize`Collect ideas`,
    structure: "balanced",
    theme: "confetti",
    text: $localize`What do we want to solve?
  Who has this problem?
  What do they do today?
  Ideas
    Small and quick
    Bold
    Borrowed from others
  What could go wrong?
  Next steps`,
  },
  {
    id: "plan",
    name: $localize`Project plan`,
    structure: "right",
    theme: "harbor",
    text: $localize`Project
  Goal
    Who benefits
    How we measure it
  Scope
    Included
    Not included
  Work
    Research
    Design
    Build
    Test
  People
  Risks`,
  },
  {
    id: "roadmap",
    name: $localize`Roadmap`,
    structure: "roadmap",
    theme: "plum",
    text: $localize`Roadmap
  First quarter
    Research
    First version
  Second quarter
    Early users
    Fixes
  Third quarter
    Release
  Fourth quarter
    What we learned`,
  },
  {
    id: "causes",
    name: $localize`Find the causes`,
    structure: "cause",
    theme: "ember",
    text: $localize`Problem
  People
    Training
    Workload
  Process
    Unclear steps
    Handovers
  Tools
    Speed
    Gaps
  Environment
    Timing
    Rules`,
  },
  {
    id: "strengths",
    name: $localize`Strengths and risks`,
    structure: "grid",
    theme: "blueprint",
    text: $localize`Where we stand
  Inside
    Strengths
      What we do well
    Weaknesses
      What holds us back
  Outside
    Opportunities
      What could help us
    Threats
      What could hurt us`,
  },
  {
    id: "decision",
    name: $localize`Decision`,
    structure: "table",
    theme: "orchard",
    text: $localize`Which way do we go?
  Option A
    For
      Reason
    Against
      Reason
  Option B
    For
      Reason
    Against
      Reason`,
  },
  {
    id: "meeting",
    name: $localize`Meeting`,
    structure: "brace",
    theme: "graphite",
    text: $localize`Meeting
  Topics
  Decisions
  Tasks
    Who does what
  Open questions`,
  },
  {
    id: "team",
    name: $localize`Team`,
    structure: "down",
    theme: "harbor",
    text: $localize`Lead
  Product
    Research
    Design
  Development
    Web
    Services
  Support`,
  },
];
export function mapOf({ text, structure, theme }: Template): MindData {
  const topics = fromText(text, "")!.mind.topics;
  return { structure, theme, topics };
}
/** A map as a picture, for the choice of an arrangement or a theme. */
export function previewOf(mind: MindData) {
  const { width, height } = layoutOf(mind);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${Math.round(height)}" viewBox="0 0 ${width} ${height}" fill="none" stroke-linecap="round" stroke-linejoin="round" font-family="system-ui,sans-serif">${mindMarkup(mind, new Map())}</svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
/** Without words, because nobody could read them in a small picture. */
const sample = (structure: Structure, theme: string): MindData => ({
  structure,
  theme,
  topics: mapOf({
    ...templates[0],
    text: "—————\n  ———\n    ——\n    ———\n  ———\n    ——\n  ———\n    ———\n    ——\n  ———\n    ——",
  }).topics,
});
const previews = new Map<string, string>();
export function sampleOf(structure: Structure, theme: string) {
  const key = structure + themeOf(theme).id;
  let picture = previews.get(key);
  if (!picture)
    previews.set(key, (picture = previewOf(sample(structure, theme))));
  return picture;
}
