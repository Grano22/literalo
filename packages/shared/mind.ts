import { z } from "zod";

/**
 * A mind map as plain data. Topics form one list, in which a parent always
 * comes before its children. That keeps changes small, makes loops impossible
 * and lets people and agents read the map from top to bottom.
 */
export const structures = [
  "balanced",
  "right",
  "left",
  "brace",
  "down",
  "up",
  "tree",
  "treeLeft",
  "roadmap",
  "roadmapDown",
  "cause",
  "causeLeft",
  "table",
  "grid",
] as const;
export type Structure = (typeof structures)[number];
export const topicShapes = [
  "round",
  "pill",
  "box",
  "line",
  "ellipse",
  "diamond",
  "hexagon",
  "none",
] as const;
export type TopicShape = (typeof topicShapes)[number];
export const lineShapes = [
  "curve",
  "elbow",
  "round",
  "straight",
  "taper",
] as const;
export type LineShape = (typeof lineShapes)[number];
/** Small signs on a topic, by what they are for. Only one of each group. */
export const symbols = {
  priority: ["p1", "p2", "p3", "p4", "p5"],
  flag: ["flag-red", "flag-orange", "flag-green", "flag-blue", "flag-purple"],
  star: ["star-yellow", "star-red", "star-green", "star-blue", "star-purple"],
  mood: ["happy", "calm", "sad", "angry", "surprised"],
  sign: [
    "idea",
    "question",
    "warning",
    "yes",
    "no",
    "plus",
    "minus",
    "info",
    "lock",
    "clock",
    "goal",
    "money",
    "people",
    "bug",
    "arrow-up",
    "arrow-down",
  ],
} as const;
export type SymbolId = (typeof symbols)[keyof typeof symbols][number];
export const allSymbols = Object.values(symbols).flat() as SymbolId[];

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const id = z.number().int().min(1);
const spot = z.number().min(-1e6).max(1e6);
const dash = z.enum(["dashed", "dotted"]).optional();
export const topicSchema = (href: z.ZodType<string>) =>
  z.strictObject({
    id,
    /** Without a parent it is the center, or a loose topic with a place. */
    parent: id.optional(),
    text: z.string().max(5000),
    /** Where a loose topic lies, counted from the center. */
    at: z.strictObject({ x: spot, y: spot }).optional(),
    /** Sums up its siblings from one to another. */
    sums: z.tuple([id, id]).optional(),
    note: z.string().max(12000).optional(),
    href: href.optional(),
    /** A bubble with a remark above the topic. */
    remark: z.string().max(500).optional(),
    symbols: z
      .array(z.enum(allSymbols as [SymbolId, ...SymbolId[]]))
      .max(8)
      .optional(),
    labels: z.array(z.string().min(1).max(60)).max(12).optional(),
    /** An icon of the library, such as lucide:server. */
    icon: z.string().max(110).optional(),
    image: z
      .strictObject({
        asset: z.uuid(),
        width: z.number().min(8).max(2000),
        height: z.number().min(8).max(2000),
      })
      .optional(),
    /** How much of the task is done. Without it the topic is no task. */
    done: z.number().int().min(0).max(100).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    assignee: z.string().max(120).optional(),
    /** The ticket or feature it stands for. */
    record: z.uuid().optional(),
    folded: z.literal(true).optional(),
    structure: z.enum(structures).optional(),
    side: z.enum(["left", "right"]).optional(),
    shape: z.enum(topicShapes).optional(),
    fill: color.optional(),
    /** The color of the branch from here on. */
    color: color.optional(),
    letterColor: color.optional(),
    size: z.number().min(6).max(200).optional(),
    bold: z.boolean().optional(),
    italic: z.literal(true).optional(),
    /** Where the words are in a box that is larger. Usually in the middle. */
    align: z.enum(["left", "center", "right"]).optional(),
    vertical: z.enum(["top", "middle", "bottom"]).optional(),
    width: z.number().min(40).max(2000).optional(),
  });
export type Topic = z.infer<ReturnType<typeof topicSchema>>;
/** A line around siblings and all below them. */
const area = z.strictObject({
  id,
  from: id,
  to: id,
  text: z.string().max(500).optional(),
  color: color.optional(),
  dash,
});
export type Area = z.infer<typeof area>;
/** A line between any two topics. */
const relation = z.strictObject({
  id,
  from: id,
  to: id,
  text: z.string().max(500).optional(),
  color: color.optional(),
  dash: z.enum(["dashed", "dotted", "solid"]).optional(),
  /** How far its middle is pulled away. */
  bend: z.strictObject({ x: spot, y: spot }).optional(),
});
export type Relation = z.infer<typeof relation>;
export const mostTopics = 5000;
export const mostDeep = 100;
export const mindFields = (href: z.ZodType<string>) => ({
  structure: z.enum(structures),
  /** The name of a set of colors. Unknown ones look like the usual one. */
  theme: z.string().max(40),
  line: z.enum(lineShapes).optional(),
  /** All branches in one color. */
  plain: z.literal(true).optional(),
  compact: z.literal(true).optional(),
  numbered: z.literal(true).optional(),
  /** Bare topics stand on their line, instead of between two lines. */
  lined: z.literal(true).optional(),
  font: z.string().max(40).optional(),
  /** Draws the map larger or smaller. */
  scale: z.number().min(0.1).max(10).optional(),
  /** Shows only this topic and what is below it. */
  focus: id.optional(),
  topics: z
    .array(topicSchema(href))
    .min(1)
    .max(mostTopics)
    .superRefine((topics, context) => {
      const deep = new Map<number, number>();
      const problem = (message: string) =>
        context.addIssue({ code: "custom", message });
      topics.forEach(({ id, parent }, i) => {
        if (deep.has(id)) problem("Two topics have the ID " + id);
        const above = parent === undefined ? -1 : deep.get(parent);
        if (above === undefined)
          problem("The parent of topic " + id + " must come before it");
        else if (above >= mostDeep) problem("The map is too deep");
        if (!i && parent !== undefined)
          problem("The first topic is the center and has no parent");
        deep.set(id, (above ?? 0) + 1);
      });
    }),
  areas: z.array(area).max(500).optional(),
  relations: z.array(relation).max(1000).optional(),
});
export type MindData = z.infer<
  z.ZodObject<ReturnType<typeof mindFields>, z.core.$strict>
>;

/** The children of every topic, in order. Topics that sum up are apart. */
export function treeOf(topics: readonly Topic[]) {
  const kids = new Map<number, Topic[]>();
  const sums = new Map<number, Topic[]>();
  const byId = new Map<number, Topic>();
  for (const topic of topics) {
    byId.set(topic.id, topic);
    if (topic.parent === undefined) continue;
    const list = topic.sums ? sums : kids;
    const known = list.get(topic.parent);
    if (known) known.push(topic);
    else list.set(topic.parent, [topic]);
  }
  const none: Topic[] = [];
  return {
    get: (id?: number) => (id === undefined ? undefined : byId.get(id)),
    kids: (id: number) => kids.get(id) ?? none,
    sums: (id: number) => sums.get(id) ?? none,
    loose: topics.filter((x, i) => i && x.parent === undefined),
  };
}
export type Tree = ReturnType<typeof treeOf>;
/** A topic and everything below it, in order. */
export function branchOf(tree: Tree, id: number): Topic[] {
  const topic = tree.get(id);
  if (!topic) return [];
  return [
    topic,
    ...[...tree.kids(id), ...tree.sums(id)].flatMap((x) =>
      branchOf(tree, x.id),
    ),
  ];
}
/** The siblings from one topic to another, or none when they are apart. */
export function rangeOf(tree: Tree, from: number, to: number) {
  const [a, b] = [tree.get(from), tree.get(to)];
  if (!a || !b || a.parent !== b.parent || a.sums || b.sums) return [];
  if (a.parent === undefined) return a === b ? [a] : [];
  const all = tree.kids(a.parent);
  const places = [all.indexOf(a), all.indexOf(b)].sort((x, y) => x - y);
  return all.slice(places[0], places[1] + 1);
}
/** How much is done, also of a topic whose parts are tasks. */
export function doneOf(
  tree: Tree,
  topic: Topic,
  /** What was summed up before, for whoever asks for many topics. */
  known?: Map<number, number | undefined>,
): number | undefined {
  if (topic.done !== undefined) return topic.done;
  if (known?.has(topic.id)) return known.get(topic.id);
  let [sum, count] = [0, 0];
  for (const kid of tree.kids(topic.id)) {
    const done = doneOf(tree, kid, known);
    if (done === undefined) continue;
    sum += done;
    count++;
  }
  const done = count ? Math.round(sum / count) : undefined;
  known?.set(topic.id, done);
  return done;
}

const line = (text: string) => text.replace(/\s*\n\s*/g, " / ").trim();
/** What a topic holds besides its words, in few letters. */
export function detailsOf(topic: Topic) {
  const { symbols, labels, done, from, to, assignee, href, record } = topic;
  return [
    ...(symbols ?? []).map((x) => ":" + x + ":"),
    ...(labels ?? []).map((x) => "#" + x.replace(/\s+/g, "-")),
    done !== undefined && done > 0 && done < 100 && done + "%",
    (from || to) && (from ?? "") + ".." + (to ?? ""),
    assignee && "@" + assignee,
    href && "<" + href + ">",
    record && "[record " + record + "]",
  ].filter((x) => !!x) as string[];
}
export type Outline = {
  /** Starts with this topic instead of the center. */
  from?: number;
  /** How many levels below the first one. */
  depth?: number;
  ids?: boolean;
  notes?: boolean;
  details?: boolean;
};
/** The map as a list that people, programs and language models can read. */
export function outlineOf(
  {
    topics,
    areas,
    relations,
  }: Pick<MindData, "topics"> & Partial<Pick<MindData, "areas" | "relations">>,
  { from, depth = Infinity, ids, notes = true, details = true }: Outline = {},
) {
  const tree = treeOf(topics);
  const rows: string[] = [];
  const shown = new Set<number>();
  const name = (id: number) =>
    (ids ? id + " " : "") + "“" + line(tree.get(id)?.text ?? "") + "”";
  const add = (topic: Topic, level: number, prefix = "") => {
    shown.add(topic.id);
    const pad = "  ".repeat(level);
    const box =
      topic.done === undefined ? "" : topic.done === 100 ? "[x] " : "[ ] ";
    const words = [
      prefix + box + (ids ? topic.id + ". " : "") + line(topic.text),
      ...(details ? detailsOf(topic) : []),
    ];
    rows.push(pad + "- " + words.join(" "));
    if (topic.remark) rows.push(pad + "  > " + line(topic.remark));
    if (notes && topic.note)
      for (const row of topic.note.trim().split("\n"))
        rows.push(pad + "  | " + row);
    const kids = tree.kids(topic.id);
    if (level >= depth) {
      const hidden = branchOf(tree, topic.id).length - 1;
      if (hidden) rows.push(pad + "  … " + hidden + " more below");
      return;
    }
    for (const kid of kids) add(kid, level + 1);
    for (const sum of tree.sums(topic.id)) {
      const [first, last] = sum.sums!;
      const range =
        first === last ? name(first) : name(first) + "–" + name(last);
      add(sum, level + 1, "(sums up " + range + ") ");
    }
  };
  const first = tree.get(from ?? topics[0].id);
  if (first) add(first, 0);
  if (from === undefined)
    for (const topic of tree.loose) add(topic, 0, "(loose) ");
  const known = (id: number) => shown.has(id);
  const extra = [
    ...(relations ?? [])
      .filter((x) => known(x.from) || known(x.to))
      .map(
        (x) =>
          "- " +
          name(x.from) +
          " → " +
          name(x.to) +
          (x.text ? ": " + line(x.text) : ""),
      ),
    ...(areas ?? [])
      .filter((x) => x.text && known(x.from))
      .map(
        (x) =>
          "- Group “" +
          line(x.text!) +
          "”: " +
          rangeOf(tree, x.from, x.to)
            .map(({ id }) => name(id))
            .join(", "),
      ),
  ];
  if (extra.length) rows.push("", "Connections and groups", ...extra);
  return rows.join("\n");
}
