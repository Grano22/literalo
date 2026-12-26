import {
  branchOf,
  mostDeep,
  mostTopics,
  rangeOf,
  symbols,
  treeOf,
  type Area,
  type MindData,
  type Relation,
  type Structure,
  type SymbolId,
  type Topic,
} from "../../../../../packages/shared/mind";
import { unzip } from "../../assets/unzip";
import { addressOf } from "../address";
import { zip } from "./zip";

/** What a file or a text gave. Some things of others are not known here. */
export type Brought = {
  mind: Pick<MindData, "topics"> &
    Partial<Pick<MindData, "structure" | "areas" | "relations">>;
  pictures: { topic: number; file: File }[];
  /** How many things were left out. */
  lost: number;
};
/** A topic as other programs keep it, with its children inside. */
type Node = Omit<Topic, "id" | "parent" | "sums"> & {
  /** The name that relations use. */
  key?: string;
  kids?: Node[];
  /** Areas and sums hold the places of the first and the last child. */
  areas?: { from: number; to: number; text?: string }[];
  sums?: { from: number; to: number; node: Node }[];
  own?: string;
  picture?: File;
};
type Link = { from: string; to: string; text?: string };

function gather(tops: Node[], links: Link[] = [], lost = 0): Brought {
  const topics: Topic[] = [];
  const areas: Area[] = [];
  const pictures: Brought["pictures"] = [];
  const keys = new Map<string, number>();
  let id = 0;
  const add = (
    node: Node,
    depth: number,
    parent?: number,
  ): number | undefined => {
    if (topics.length >= mostTopics || depth >= mostDeep) return void lost++;
    const {
      key,
      kids = [],
      areas: around = [],
      sums = [],
      picture,
      own,
      ...rest
    } = node;
    const topic: Topic = {
      ...Object.fromEntries(
        Object.entries(rest).filter(([, x]) => x !== undefined),
      ),
      id: ++id,
      ...(parent && { parent }),
      text: rest.text.trim().slice(0, 5000),
    };
    if (rest.note) topic.note = rest.note.trim().slice(0, 12000) || undefined;
    if (!topic.note) delete topic.note;
    topics.push(topic);
    if (key) keys.set(key, topic.id);
    if (picture) pictures.push({ topic: topic.id, file: picture });
    const ids = kids.map((x) => add(x, depth + 1, topic.id));
    const range = ({ from, to }: { from: number; to: number }) => {
      const held = ids.slice(from, to + 1).filter((x) => x !== undefined);
      return held.length
        ? ([held[0], held.at(-1)!] as [number, number])
        : undefined;
    };
    for (const area of around) {
      const ends = range(area);
      if (ends)
        areas.push({
          id: 0,
          from: ends[0],
          to: ends[1],
          ...(area.text && { text: area.text.slice(0, 500) }),
        });
    }
    if (own !== undefined)
      areas.push({
        id: 0,
        from: topic.id,
        to: topic.id,
        ...(own && { text: own.slice(0, 500) }),
      });
    for (const sum of sums) {
      const ends = range(sum);
      const place = ends && add(sum.node, depth + 1, topic.id);
      const made = topics.find((x) => x.id === place);
      if (made) made.sums = ends;
      else lost++;
    }
    return topic.id;
  };
  const [center, ...loose] = tops;
  add({ ...center, at: undefined }, 0);
  for (const node of loose) add({ at: { x: 0, y: 0 }, ...node }, 0);
  const relations = links.flatMap(({ from, to, text }): Relation[] => {
    const [a, b] = [keys.get(from), keys.get(to)];
    if (!a || !b) return (lost++, []);
    return [
      { id: ++id, from: a, to: b, ...(text && { text: text.slice(0, 500) }) },
    ];
  });
  for (const area of areas) area.id = ++id;
  return {
    mind: {
      topics,
      ...(areas.length && { areas }),
      ...(relations.length && { relations }),
    },
    pictures,
    lost,
  };
}

/** Reads indented lines, lists and headings, as people and models write them. */
export function fromText(text: string, title: string): Brought | undefined {
  const rows = text.replace(/\r/g, "").replaceAll("\t", "    ").split("\n");
  const headed = rows.some((x) => /^#{1,6} /.test(x));
  const listed = headed || rows.some((x) => /^\s*[-*+•] /.test(x));
  const top: Node = { text: title, kids: [] };
  // The open topics, each with how far it stands in. Headings come before lists.
  let above: { deep: number; node: Node }[] = [{ deep: -Infinity, node: top }];
  let last: Node | undefined;
  let fenced = false;
  for (const row of rows) {
    if (/^\s*```/.test(row)) fenced = !fenced;
    if (!row.trim()) continue;
    const heading = !fenced && /^(#{1,6})\s+(.*?)\s*#*$/.exec(row);
    const item = !fenced && /^(\s*)(?:[-*+•]|\d{1,3}[.)])\s+(.*)$/.exec(row);
    const plain = !listed && /^(\s*)(.*)$/.exec(row);
    const found = heading || item || plain;
    if (!found) {
      if (last)
        last.note =
          (last.note ? last.note + "\n" : "") +
          row.trim().replace(/^[>|] ?/, "");
      continue;
    }
    const deep = heading ? found[1].length - 1000 : found[1].length;
    let words = found[2].trim();
    const node: Node = { text: "", kids: [] };
    const box = /^\[([ xX])\]\s+(.*)$/.exec(words);
    if (box) {
      node.done = box[1] === " " ? 0 : 100;
      words = box[2];
    }
    const link = /^\[([^\]]+)\]\((\S+)\)$/.exec(words);
    const href = link && addressOf(link[2]);
    if (href) {
      node.href = href;
      words = link[1];
    }
    node.text = words.replace(/^(\*\*|__)(.*)\1$/, "$2");
    above = above.filter((x) => x.deep < deep);
    above.at(-1)!.node.kids!.push(node);
    above.push({ deep, node });
    last = node;
  }
  const kids = top.kids!;
  if (!kids.length) return;
  // One line above all others is the center.
  return gather([kids.length === 1 && kids[0].kids!.length ? kids[0] : top]);
}

const parse = (text: string) => {
  const page = new DOMParser().parseFromString(text, "application/xml");
  if (page.querySelector("parsererror")) throw Error("No XML");
  return page.documentElement;
};
const inside = (element: Element, name: string) =>
  [...element.children].filter((x) => x.localName === name);
const color = (value?: string | null) =>
  /^#[0-9a-f]{6}$/i.test(value ?? "") ? value!.toLowerCase() : undefined;

function fromOpml(root: Element, title: string) {
  const read = (x: Element): Node => ({
    text: x.getAttribute("text") ?? x.getAttribute("title") ?? "",
    note: x.getAttribute("_note") ?? undefined,
    href:
      addressOf(x.getAttribute("url") ?? x.getAttribute("htmlUrl") ?? "") ||
      undefined,
    kids: inside(x, "outline").map(read),
  });
  const [body] = inside(root, "body");
  const tops = body ? inside(body, "outline").map(read) : [];
  if (!tops.length) return;
  const name = root.querySelector("head > title")?.textContent;
  return gather([
    tops.length === 1 ? tops[0] : { text: name || title, kids: tops },
  ]);
}
function fromFreeMind(root: Element) {
  const links: Link[] = [];
  const read = (x: Element, depth = 0): Node => {
    const key = x.getAttribute("ID") ?? undefined;
    const rich = (type: string) =>
      inside(x, "richcontent")
        .find((y) => y.getAttribute("TYPE") === type)
        ?.textContent?.trim();
    const kids = inside(x, "node");
    if (key)
      for (const arrow of inside(x, "arrowlink"))
        links.push({
          from: key,
          to: arrow.getAttribute("DESTINATION") ?? "",
          text: arrow.getAttribute("MIDDLE_LABEL") ?? undefined,
        });
    const side = x.getAttribute("POSITION");
    return {
      key,
      text: x.getAttribute("TEXT") ?? rich("NODE") ?? "",
      note: rich("NOTE"),
      href: addressOf(x.getAttribute("LINK") ?? "") || undefined,
      folded: (depth && x.getAttribute("FOLDED") === "true") || undefined,
      side:
        depth === 1 && (side === "left" || side === "right") ? side : undefined,
      fill: color(x.getAttribute("BACKGROUND_COLOR")),
      letterColor: color(x.getAttribute("COLOR")),
      kids: kids.map((y) => read(y, depth + 1)),
      ...(inside(x, "cloud").length && { own: "" }),
    } as Node;
  };
  const [center] = inside(root, "node");
  return center && gather([read(center)], links);
}

/** The names that .xmind files use for what is known here. */
const arrangements: [Structure, RegExp, string][] = [
  ["balanced", /ui\.map/, "org.xmind.ui.map.unbalanced"],
  ["right", /logic\.right/, "org.xmind.ui.logic.right"],
  ["left", /logic\.left/, "org.xmind.ui.logic.left"],
  ["brace", /brace/, "org.xmind.ui.brace.right"],
  ["up", /org-chart\.up/, "org.xmind.ui.org-chart.up"],
  ["down", /org-chart/, "org.xmind.ui.org-chart.down"],
  ["treeLeft", /tree\.left/, "org.xmind.ui.tree.left"],
  ["tree", /tree(?!table)/, "org.xmind.ui.tree.right"],
  ["roadmapDown", /timeline\.vertical/, "org.xmind.ui.timeline.vertical"],
  ["roadmap", /timeline/, "org.xmind.ui.timeline.horizontal"],
  ["causeLeft", /fishbone\.right/, "org.xmind.ui.fishbone.rightHeaded"],
  ["cause", /fishbone/, "org.xmind.ui.fishbone.leftHeaded"],
  ["table", /treetable/, "org.xmind.ui.treetable"],
  ["grid", /spreadsheet/, "org.xmind.ui.spreadsheet"],
];
const structureOf = (name?: unknown) =>
  typeof name === "string"
    ? arrangements.find(([, pattern]) => pattern.test(name))?.[0]
    : undefined;
/** The first name is written, all of them are read. */
const markers: [SymbolId, ...string[]][] = [
  ["p1", "priority-1"],
  ["p2", "priority-2"],
  ["p3", "priority-3"],
  ["p4", "priority-4"],
  ["p5", "priority-5", "priority-6", "priority-7", "priority-8", "priority-9"],
  ["flag-red", "flag-red"],
  ["flag-orange", "flag-orange", "flag-yellow"],
  ["flag-green", "flag-green", "flag-dark-green"],
  ["flag-blue", "flag-blue", "flag-dark-blue", "flag-gray", "flag-dark-gray"],
  ["flag-purple", "flag-purple"],
  ["star-yellow", "star-yellow", "star-orange"],
  ["star-red", "star-red"],
  ["star-green", "star-green", "star-dark-green"],
  ["star-blue", "star-blue", "star-dark-blue", "star-gray", "star-dark-gray"],
  ["star-purple", "star-purple"],
  ["happy", "smiley-smile", "smiley-laugh"],
  ["calm", "smiley-boring", "smiley-embarrass"],
  ["sad", "smiley-cry"],
  ["angry", "smiley-angry"],
  ["surprised", "smiley-surprise"],
  ["idea", "other-lightbulb"],
  ["question", "symbol-question", "other-question"],
  ["warning", "symbol-attention", "symbol-exclam", "other-exclam"],
  ["yes", "symbol-right", "other-yes"],
  ["no", "symbol-wrong", "other-no", "symbol-no-entry"],
  ["plus", "symbol-plus"],
  ["minus", "symbol-minus"],
  ["info", "symbol-info"],
  ["lock", "other-lock"],
  ["clock", "other-clock"],
  ["goal", "symbol-pin"],
  ["people", "people-purple", "other-people", "other-people2"],
  ["bug", "other-bomb"],
  ["arrow-up", "arrow-up"],
  ["arrow-down", "arrow-down"],
];
const tasks: [string, number][] = [
  ["start", 0],
  ["oct", 12],
  ["quarter", 25],
  ["3oct", 37],
  ["half", 50],
  ["5oct", 62],
  ["3quar", 75],
  ["7oct", 87],
  ["done", 100],
];
/** Only one of a kind fits on a topic, except of the signs. */
export function toggledSymbol(list: readonly SymbolId[] = [], id: SymbolId) {
  if (list.includes(id)) return list.filter((x) => x !== id);
  const group = Object.entries(symbols).find(([, all]) =>
    (all as readonly SymbolId[]).includes(id),
  )!;
  const rest =
    group[0] === "sign"
      ? list
      : list.filter((x) => !(group[1] as readonly SymbolId[]).includes(x));
  return [...rest, id].slice(-8);
}

/** Only what is really there, because files of others can hold anything. */
type Loose = { [key: string]: unknown };
const object = (x: unknown): Loose =>
  x && typeof x === "object" ? (x as Loose) : {};
const list = (x: unknown): Loose[] => (Array.isArray(x) ? x.map(object) : []);
const string = (x: unknown) => (typeof x === "string" ? x : undefined);

function fromXmind(sheet: Loose, files: Map<string, Uint8Array<ArrayBuffer>>) {
  let lost = 0;
  const range = (value: unknown, count: number) => {
    const [, from, to] = /^\((\d+),(\d+)\)$/.exec(string(value) ?? "") ?? [];
    return from ? { from: +from, to: Math.min(+to, count - 1) } : undefined;
  };
  const read = (value: unknown, depth = 0): Node => {
    const x = object(value);
    const children = object(x.children);
    const kids = depth > mostDeep ? [] : list(children.attached);
    const node: Node = {
      key: string(x.id),
      text: string(x.title) ?? "",
      note: string(object(object(x.notes).plain).content),
      structure: depth ? structureOf(x.structureClass) : undefined,
      folded: (depth && x.branch === "folded") || undefined,
      kids: kids.map((y) => read(y, depth + 1)),
    };
    const href = string(x.href);
    if (href) (node.href = addressOf(href) || undefined) ?? lost++;
    const labels = Array.isArray(x.labels) ? x.labels : [];
    const names = labels.flatMap((y) => string(y)?.trim().slice(0, 60) || []);
    if (names.length) node.labels = names.slice(0, 12);
    let found: SymbolId[] = [];
    for (const { markerId } of list(x.markers)) {
      const name = string(markerId) ?? "";
      const task = tasks.find(([id]) => "task-" + id === name);
      const known = markers.find((all) => all.includes(name, 1));
      if (task) node.done = task[1];
      else if (known && !found.includes(known[0]))
        found = toggledSymbol(found, known[0]);
      else if (name.startsWith("people-"))
        found = [...new Set([...found, "people" as const])];
      else lost++;
    }
    if (found.length) node.symbols = found;
    const [remark] = list(children.callout);
    if (remark) node.remark = string(remark.title)?.slice(0, 500);
    const source = string(object(x.image).src)?.split("/").pop();
    const bytes = files.get(source ?? "");
    if (bytes)
      node.picture = new File([bytes], source!, { type: imageType(source!) });
    else if (source) lost++;
    const { x: left, y: top } = object(x.position);
    if (typeof left === "number" && typeof top === "number" && !depth)
      node.at = { x: left, y: top };
    node.areas = list(x.boundaries).flatMap((y) => {
      if (y.range === "master") node.own = string(y.title) ?? "";
      const place = range(y.range, kids.length);
      return place ? [{ ...place, text: string(y.title) }] : [];
    });
    const sums = list(children.summary);
    node.sums = list(x.summaries).flatMap((y) => {
      const place = range(y.range, kids.length);
      const topic = sums.find(({ id }) => id === y.topicId);
      return place && topic ? [{ ...place, node: read(topic, depth + 1) }] : [];
    });
    return node;
  };
  const root = object(sheet.rootTopic);
  const loose = list(object(root.children).detached).map((x) => read(x));
  const links = list(sheet.relationships).map((x) => ({
    from: string(x.end1Id) ?? "",
    to: string(x.end2Id) ?? "",
    text: string(x.title),
  }));
  const brought = gather([read(root), ...loose], links, lost);
  const structure = structureOf(root.structureClass) ?? "balanced";
  return {
    ...brought,
    lost: brought.lost,
    mind: { ...brought.mind, structure },
  };
}
const imageType = (name: string) =>
  "image/" +
  (name.split(".").pop() ?? "png").toLowerCase().replace("jpg", "jpeg");
/** Files from before 2020 keep the same things as XML. */
function sheetsOf(xml: string): Loose[] {
  const topic = (x: Element): Loose => {
    const text = (name: string) => inside(x, name)[0]?.textContent ?? undefined;
    const children: Loose = {};
    for (const group of inside(x, "children").flatMap((y) =>
      inside(y, "topics"),
    ))
      children[group.getAttribute("type") ?? "attached"] = inside(
        group,
        "topic",
      ).map(topic);
    const all = (outer: string, inner: string) =>
      inside(x, outer).flatMap((y) => inside(y, inner));
    const [image] = inside(x, "img");
    return {
      id: x.getAttribute("id"),
      title: text("title"),
      structureClass: x.getAttribute("structure-class"),
      branch: x.getAttribute("branch"),
      href: x.getAttribute("xlink:href") ?? undefined,
      notes: { plain: { content: all("notes", "plain")[0]?.textContent } },
      labels: all("labels", "label").map((y) => y.textContent),
      markers: all("marker-refs", "marker-ref").map((y) => ({
        markerId: y.getAttribute("marker-id"),
      })),
      boundaries: all("boundaries", "boundary").map((y) => ({
        range: y.getAttribute("range"),
        title: inside(y, "title")[0]?.textContent,
      })),
      summaries: all("summaries", "summary").map((y) => ({
        range: y.getAttribute("range"),
        topicId: y.getAttribute("topic-id"),
      })),
      ...(image && { image: { src: image.getAttribute("xhtml:src") } }),
      children,
    };
  };
  return inside(parse(xml), "sheet").map((sheet) => ({
    rootTopic: inside(sheet, "topic").map(topic)[0],
    relationships: inside(sheet, "relationships")
      .flatMap((x) => inside(x, "relationship"))
      .map((x) => ({
        end1Id: x.getAttribute("end1"),
        end2Id: x.getAttribute("end2"),
        title: inside(x, "title")[0]?.textContent,
      })),
  }));
}

/** Files that hold maps, by their ending. */
export const readable = [".xmind", ".md", ".markdown", ".txt", ".opml", ".mm"];
export const isMindFile = ({ name }: { name: string }) =>
  readable.some((x) => name.toLowerCase().endsWith(x));
/** Reads every map of a file. Files without one give nothing. */
export async function readMinds(file: File): Promise<Brought[]> {
  const title = file.name.replace(/\.[^.]*$/, "");
  const name = file.name.toLowerCase();
  if (name.endsWith(".xmind")) {
    const { entries } = await unzip(await file.arrayBuffer());
    const files = new Map(entries.map((x) => [x.name, x.bytes]));
    const text = (name: string) => {
      const bytes = files.get(name);
      return bytes && new TextDecoder().decode(bytes);
    };
    const json = text("content.json");
    const sheets = json
      ? list(JSON.parse(json))
      : sheetsOf(text("content.xml") ?? "");
    return sheets.filter((x) => x.rootTopic).map((x) => fromXmind(x, files));
  }
  const text = await file.text();
  const found = /\.(opml|mm)$/.test(name)
    ? name.endsWith(".mm")
      ? fromFreeMind(parse(text))
      : fromOpml(parse(text), title)
    : fromText(text, title);
  return found ? [found] : [];
}

const flat = (text: string) => text.replace(/\s*\n\s*/g, " ").trim();
/** Headings for the first levels, then lists. */
export function toMarkdown({ topics }: Pick<MindData, "topics">) {
  const tree = treeOf(topics);
  const rows: string[] = [];
  const add = (topic: Topic, level: number) => {
    const { text, href, done, note } = topic;
    const words = href ? `[${flat(text)}](${href})` : flat(text);
    const box = done === undefined ? "" : done === 100 ? "[x] " : "[ ] ";
    const deep = level > 1 && "  ".repeat(level - 2);
    if (deep === false)
      rows.push(
        ...(rows.length ? [""] : []),
        "#".repeat(level + 1) + " " + words,
        "",
      );
    else rows.push(deep + "- " + box + words);
    if (note)
      rows.push(
        ...note
          .trim()
          .split("\n")
          .map((x) => (deep === false ? "" : deep + "  ") + x),
      );
    if (note && deep === false) rows.push("");
    for (const kid of [...tree.kids(topic.id), ...tree.sums(topic.id)])
      add(kid, level + 1);
  };
  add(topics[0], 0);
  for (const topic of tree.loose) add(topic, 1);
  return (
    rows
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim() + "\n"
  );
}
/** Lines that are indented with tabs, for other programs. */
export function toText(topics: readonly Topic[], ids?: Iterable<number>) {
  const tree = treeOf(topics);
  const tops = ids ? [...ids] : [topics[0], ...tree.loose].map((x) => x.id);
  return tops
    .flatMap((id) => {
      const add = (topic: Topic, level: number): string[] => [
        "\t".repeat(level) + flat(topic.text),
        ...[...tree.kids(topic.id), ...tree.sums(topic.id)].flatMap((x) =>
          add(x, level + 1),
        ),
      ];
      return add(tree.get(id)!, 0);
    })
    .join("\n");
}
const xml = (text: string) =>
  text
    // Files must not hold these letters at all.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/[&<>"\n\t]/g, (c) => `&#${c.charCodeAt(0)};`);
export function toOpml({ topics }: Pick<MindData, "topics">) {
  const tree = treeOf(topics);
  const add = (topic: Topic): string => {
    const { text, note, href } = topic;
    const kids = [...tree.kids(topic.id), ...tree.sums(topic.id)]
      .map(add)
      .join("");
    return `<outline text="${xml(text)}"${note ? ` _note="${xml(note)}"` : ""}${href ? ` type="link" url="${xml(href)}"` : ""}${kids ? `>${kids}</outline>` : "/>"}`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0"><head><title>${xml(topics[0].text)}</title></head><body>${[topics[0], ...tree.loose].map(add).join("")}</body></opml>\n`;
}
export function toXmind(
  mind: MindData,
  pictures: Map<
    string,
    { name: string; bytes: Uint8Array<ArrayBuffer> }
  > = new Map(),
) {
  const { topics, areas = [], relations = [], structure } = mind;
  const tree = treeOf(topics);
  const name = (id: number) => "t" + id;
  const className = (x?: Structure) =>
    arrangements.find(([id]) => id === x)?.[2];
  const place = (parent: number, from: number, to: number) => {
    const order = tree.kids(parent);
    const held = rangeOf(tree, from, to);
    return `(${order.indexOf(held[0])},${order.indexOf(held.at(-1)!)})`;
  };
  const write = (topic: Topic): Loose => {
    const { id, text, note, href, folded, remark, done, assignee, from, to } =
      topic;
    const kids = tree.kids(id);
    const sums = tree.sums(id);
    const near =
      done === undefined ? undefined : tasks.findLast(([, x]) => x <= done);
    const marks = [
      ...(near ? ["task-" + near[0]] : []),
      ...(topic.symbols ?? []).flatMap(
        (x) => markers.find(([id]) => id === x)?.[1] ?? [],
      ),
    ];
    const labels = [
      ...(topic.labels ?? []),
      ...(assignee ? ["@" + assignee] : []),
      ...(from || to ? [(from ?? "") + ".." + (to ?? "")] : []),
    ];
    const around = areas.flatMap((x): Loose[] => {
      const first = tree.get(x.from);
      const title = x.text && { title: x.text };
      if (first?.parent === id)
        return [{ id: name(x.id), range: place(id, x.from, x.to), ...title }];
      return first === topic && first.parent === undefined
        ? [{ id: name(x.id), range: "master", ...title }]
        : [];
    });
    const picture = pictures.get(topic.image?.asset ?? "");
    const loose = topic === topics[0] ? tree.loose : [];
    const children = {
      ...(kids.length && { attached: kids.map(write) }),
      ...(loose.length && {
        detached: loose.map((x) => ({
          ...write(x),
          position: x.at ?? { x: 0, y: 0 },
        })),
      }),
      ...(sums.length && { summary: sums.map(write) }),
      ...(remark && { callout: [{ id: name(id) + "-remark", title: remark }] }),
    };
    const shape = className(topic === topics[0] ? structure : topic.structure);
    return {
      id: name(id),
      title: text,
      ...(shape && { structureClass: shape }),
      ...(note && { notes: { plain: { content: note } } }),
      ...(href && { href }),
      ...(folded && { branch: "folded" }),
      ...(marks.length && { markers: marks.map((markerId) => ({ markerId })) }),
      ...(labels.length && { labels }),
      ...(picture && {
        image: {
          src: "xap:resources/" + picture.name,
          width: topic.image!.width,
          height: topic.image!.height,
        },
      }),
      ...(around.length && { boundaries: around }),
      ...(sums.length && {
        summaries: sums.map((x) => ({
          id: name(x.id) + "-range",
          range: place(id, ...x.sums!),
          topicId: name(x.id),
        })),
      }),
      ...(Object.keys(children).length && { children }),
    };
  };
  const sheet = {
    id: "sheet",
    class: "sheet",
    title: flat(topics[0].text) || "1",
    rootTopic: { class: "topic", ...write(topics[0]) },
    ...(relations.length && {
      relationships: relations.map((x) => ({
        id: name(x.id),
        end1Id: name(x.from),
        end2Id: name(x.to),
        ...(x.text && { title: x.text }),
      })),
    }),
  };
  const files = [...pictures.values()].map((x) => ({
    ...x,
    name: "resources/" + x.name,
  }));
  const entries = [
    "content.json",
    "metadata.json",
    ...files.map((x) => x.name),
  ];
  const json = (name: string, value: unknown) => ({
    name,
    bytes: new TextEncoder().encode(JSON.stringify(value)),
  });
  return zip([
    json("content.json", [sheet]),
    json("metadata.json", {}),
    json("manifest.json", {
      "file-entries": Object.fromEntries(entries.map((x) => [x, {}])),
    }),
    ...files,
  ]);
}
/** A part of a map as a list of its own, for the clipboard. */
export const copied = (mind: Pick<MindData, "topics">, ids: number[]) => {
  const tree = treeOf(mind.topics);
  return ids.flatMap((id) => branchOf(tree, id));
};
