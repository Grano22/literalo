import {
  doneOf,
  rangeOf,
  treeOf,
  type Area,
  type LineShape,
  type MindData,
  type Structure,
  type Topic,
} from "../../../../../packages/shared/mind";
import { mix } from "../colors";
import { boundsOf, cornersOf, type Box, type Point } from "../path";
import { textWidth } from "../text";
import { cellOf, styleOf, themeOf, type Style } from "./looks";
import {
  contentOf,
  forgetTopics,
  memoOf,
  shareBefore,
  outline,
  type Content,
  type Mark,
} from "./node";

/** A place on the map with what is painted there. */
export type Group = {
  x: number;
  y: number;
  /** Everything it paints, on the map. */
  ink: Box;
  marks: Mark[];
  topic?: number;
};
export type Way = "right" | "left" | "down" | "up";
export type Placed = Box & {
  topic: Topic;
  level: number;
  style: Style;
  content: Content;
  /** Where the content starts, when the topic is larger than it. */
  dx: number;
  dy: number;
  /** Where its children are. */
  way: Way;
  /** Where its children are folded and unfolded. */
  fold?: Point;
  /** Everything from this topic on. */
  whole: Box;
};
export type Layout = {
  width: number;
  height: number;
  /** The middle of the first topic. It stays when the map grows. */
  center: Point;
  groups: Group[];
  nodes: Map<number, Placed>;
  areas: { id: number; box: Box }[];
  relations: { id: number; points: Point[]; middle: Point }[];
};
/** Inside a map, some also grow up or to the left. */
type Inner =
  | Structure
  | "list"
  | "listLeft"
  | "listUp"
  | "listUpLeft"
  | "braceLeft"
  | "roadmapLeft";
const ways: Partial<Record<Inner, Way>> = {
  left: "left",
  causeLeft: "left",
  braceLeft: "left",
  roadmapLeft: "left",
  down: "down",
  tree: "down",
  treeLeft: "down",
  list: "down",
  listLeft: "down",
  table: "down",
  grid: "down",
  roadmapDown: "down",
  up: "up",
  listUp: "up",
  listUpLeft: "up",
};
/** Where a branch leads to, seen from its parent. */
const awayOf = (given: Inner): Way =>
  given === "list" || given === "listUp"
    ? "right"
    : given === "listLeft" || given === "listUpLeft"
      ? "left"
      : (ways[given] ?? "right");
/**
 * A branch never opens back to its parent, because the line from there would
 * run through its topics.
 */
const turned: Record<Way, Partial<Record<Inner, Inner>>> = {
  left: {
    right: "left",
    balanced: "left",
    brace: "braceLeft",
    cause: "causeLeft",
    roadmap: "roadmapLeft",
  },
  right: { left: "right", balanced: "right", causeLeft: "cause" },
  down: { up: "down" },
  up: { down: "up", tree: "listUp", treeLeft: "listUpLeft" },
};
type Rect = { l: number; t: number; r: number; b: number };
/** A topic with everything below it, from the corner of the topic. */
type Block = Rect & {
  topic: Topic;
  w: number;
  h: number;
  level: number;
  style: Style;
  content: Content;
  way: Way;
  fold?: Point;
  stretched?: boolean;
  kids: { block: Block; x: number; y: number }[];
  back: Mark[];
  lines: Mark[];
  areas: { id: number; rect: Rect }[];
  /** Where a bone of a cause map stands on its spine. */
  foot?: Point;
  /** What the topic itself paints. It is made once. */
  front?: Mark[];
};
/**
 * What was laid out before. Topics never change, so a branch looks the same as
 * long as all of its topics are the same objects. A letter in a large map then
 * costs as much as the topics on the way to the center.
 */
let lastStamp = 0;
/** Seen from a parent: along its children, and away from it. */
type Seen = { u0: number; u1: number; v0: number; v1: number };
const flat = (way: Way) => way === "right" || way === "left";
const seen = (way: Way, { l, t, r, b }: Rect): Seen =>
  ({
    right: { u0: t, u1: b, v0: l, v1: r },
    left: { u0: t, u1: b, v0: -r, v1: -l },
    down: { u0: l, u1: r, v0: t, v1: b },
    up: { u0: l, u1: r, v0: -b, v1: -t },
  })[way];
const point = (way: Way, u: number, v: number): Point =>
  ({
    right: { x: v, y: u },
    left: { x: -v, y: u },
    down: { x: u, y: v },
    up: { x: u, y: -v },
  })[way];
const rectOf = (way: Way, { u0, u1, v0, v1 }: Seen): Rect => {
  const [a, b] = [point(way, u0, v0), point(way, u1, v1)];
  return {
    l: Math.min(a.x, b.x),
    t: Math.min(a.y, b.y),
    r: Math.max(a.x, b.x),
    b: Math.max(a.y, b.y),
  };
};
const by = ({ l, t, r, b }: Rect, x: number, y: number): Rect => ({
  l: l + x,
  t: t + y,
  r: r + x,
  b: b + y,
});
const union = (all: Rect[]): Rect => ({
  l: Math.min(...all.map((x) => x.l)),
  t: Math.min(...all.map((x) => x.t)),
  r: Math.max(...all.map((x) => x.r)),
  b: Math.max(...all.map((x) => x.b)),
});
const n = (x: number) => Math.round(x * 10) / 10;
const p = ({ x, y }: Point) => n(x) + " " + n(y);

/** A line from a parent to a child, which both lie along the same way. */
function lineOf(
  shape: LineShape,
  way: Way,
  [u0, v0]: [number, number],
  [u1, v1]: [number, number],
  /** Where right angles turn. */
  turn: number,
  /** Where the branch starts. From here on the line is straight. */
  start: number,
  color: string,
  width: number,
): Mark {
  const at = (u: number, v: number) => p(point(way, u, v));
  const mark = { type: "path", stroke: color, width } as const;
  const far = Math.abs(u1 - u0);
  if (far < 1) return { ...mark, d: `M${at(u0, v0)}L${at(u1, v1)}` };
  const rest = (u: number) => (v1 - start > 0.5 ? "L" + at(u, v1) : "");
  if (shape === "straight")
    return { ...mark, d: `M${at(u0, v0)}L${at(u1, start)}${rest(u1)}` };
  const half = (v0 + start) / 2;
  if (shape === "curve")
    return {
      ...mark,
      d: `M${at(u0, v0)}C${at(u0, half)} ${at(u1, half)} ${at(u1, start)}${rest(u1)}`,
    };
  if (shape === "taper") {
    const [thick, thin] = [width * 1.5, width / 2.4];
    const d = `M${at(u0 - thick, v0)}C${at(u0 - thick, half)} ${at(u1 - thin, half)} ${at(u1 - thin, start)}${rest(u1 - thin)}L${at(u1 + thin, v1)}L${at(u1 + thin, start)}C${at(u1 + thin, half)} ${at(u0 + thick, half)} ${at(u0 + thick, v0)}Z`;
    return { type: "path", d, fill: color };
  }
  const round =
    shape === "round" ? Math.min(12, far / 2, Math.abs(v1 - turn)) : 0;
  const sign = Math.sign(u1 - u0);
  const d =
    `M${at(u0, v0)}L${at(u0, turn - round)}` +
    (round ? `Q${at(u0, turn)} ${at(u0 + sign * round, turn)}` : "") +
    `L${at(u1 - sign * round, turn)}` +
    (round ? `Q${at(u1, turn)} ${at(u1, turn + round)}` : "") +
    `L${at(u1, v1)}`;
  return { ...mark, d };
}
/** Neighbours that look the same become one path, which is painted at once. */
function joined(marks: Mark[]) {
  const all: Mark[] = [];
  for (const mark of marks) {
    const last = all.at(-1);
    const same =
      mark.type === "path" &&
      last?.type === "path" &&
      mark.stroke === last.stroke &&
      mark.fill === last.fill &&
      mark.width === last.width &&
      !(mark.dash || last.dash || mark.x || last.x || mark.y || last.y);
    if (same) all[all.length - 1] = { ...last, d: last.d + mark.d };
    else all.push(mark);
  }
  return all;
}
/** A brace with its tip at one side and open to the other. */
function brace(
  way: Way,
  [u0, u1]: [number, number],
  tip: number,
  from: number,
  to: number,
  color: string,
): Mark {
  const at = (u: number, v: number) => p(point(way, u, v));
  const half = (from + to) / 2;
  const c = Math.max(0, Math.min(9, (tip - u0) / 2, (u1 - tip) / 2));
  const d = `M${at(u0, to)}Q${at(u0, half)} ${at(u0 + c, half)}L${at(tip - c, half)}Q${at(tip, half)} ${at(tip, from)}Q${at(tip, half)} ${at(tip + c, half)}L${at(u1 - c, half)}Q${at(u1, half)} ${at(u1, to)}`;
  return { type: "path", d, stroke: color, width: 2 };
}
const titleSize = 13;
const titleHigh = 22;

function build(mind: MindData): Layout {
  const { topics } = mind;
  const tree = treeOf(topics);
  const theme = themeOf(mind.theme);
  const line = mind.line ?? theme.line;
  const tight = mind.compact ? 0.62 : 1;
  const palette = mind.plain ? theme.branches.slice(0, 1) : theme.branches;
  const areasBy = new Map<number, Area[]>();
  for (const area of mind.areas ?? []) {
    const parent = tree.get(area.from)?.parent ?? 0;
    areasBy.set(parent, [...(areasBy.get(parent) ?? []), area]);
  }
  /** Tasks are rolled up into the topics above them. */
  const done = new Map<number, number>();
  if (topics.some((x) => x.done !== undefined)) {
    const known = new Map<number, number | undefined>();
    for (const topic of topics) {
      const sum = doneOf(tree, topic, known);
      if (sum !== undefined) done.set(topic.id, sum);
    }
  }
  const stamped = new Map<number, number>();
  /** A number that stays the same while nothing in the branch changes. */
  const stampOf = (topic: Topic): number => {
    const { id } = topic;
    const now = stamped.get(id);
    if (now !== undefined) return now;
    const memo = memoOf(topic);
    const { of } = memo;
    let [at, same] = [0, memo.stamp > 0];
    const see = (part: unknown) => {
      if (of[at] !== part) {
        same = false;
        of[at] = part;
      }
      at++;
    };
    see(done.get(id));
    for (const kid of tree.kids(id)) see(stampOf(kid));
    see("sums");
    for (const sum of tree.sums(id)) see(stampOf(sum));
    for (const area of areasBy.get(id) ?? []) see(area);
    if (of.length !== at) {
      same = false;
      of.length = at;
    }
    if (!same) memo.stamp = ++lastStamp;
    const { stamp } = memo;
    stamped.set(id, stamp);
    return stamp;
  };
  const look = [
    mind.theme,
    line,
    !!mind.plain,
    !!mind.compact,
    !!mind.numbered,
    !!mind.lined,
    mind.font,
  ].join();

  const leaf = (
    topic: Topic,
    level: number,
    branch: string,
    number: string,
    cell?: { width: number; height: number },
  ): Block => {
    let style = styleOf(mind, topic, level, branch);
    if (cell) {
      const fill = topic.fill ?? (level < 2 ? branch : mix(branch, 0.12));
      style = cellOf(styleOf(mind, { ...topic, fill }, level, branch));
    }
    const content = contentOf(topic, style, number, done.get(topic.id));
    const w = cell ? Math.max(cell.width, content.width) : content.width;
    const h = cell ? Math.max(cell.height, content.height) : content.height;
    return {
      topic,
      level,
      style,
      content,
      w,
      h,
      stretched: !!cell,
      l: Math.min(0, w / 2 - content.width / 2),
      t: -content.over,
      r: w,
      b: h,
      way: "right",
      kids: [],
      back: [],
      lines: [],
      areas: [],
    };
  };
  const include = (block: Block, rect: Rect) =>
    Object.assign(block, union([block, rect]));
  const hang = (to: Block, block: Block, x: number, y: number) => {
    to.kids.push({ block, x, y });
    include(to, by(block, x, y));
  };
  /** Where lines meet a topic, along its siblings. */
  const touch = ({ w, h, style }: Block, way: Way) =>
    flat(way) ? (style.shape === "line" ? h : h / 2) : w / 2;
  const colorOf = (topic: Topic, level: number, i: number, above: string) =>
    topic.color ?? (level === 1 ? palette[i % palette.length] : above);
  const thick = (level: number) => (level < 2 ? 3 : 2);

  type Kid = { topic: Topic; block: Block };
  type Laid = { kid: Kid; u: number; v: number };
  /** The areas and sums of some siblings, with places instead of IDs. */
  const rangesOf = (parent: number, kids: Kid[]) => {
    const place = new Map(kids.map(({ topic }, i) => [topic.id, i]));
    const find = (from: number, to: number) => {
      const all = rangeOf(tree, from, to).flatMap(
        ({ id }) => place.get(id) ?? [],
      );
      return all.length
        ? { a: Math.min(...all), b: Math.max(...all) }
        : undefined;
    };
    const small = <T extends { a: number; b: number }>(x: T, y: T) =>
      x.b - x.a - (y.b - y.a);
    const areas = (areasBy.get(parent) ?? [])
      .flatMap((area) => {
        const range = find(area.from, area.to);
        return range ? [{ area, ...range }] : [];
      })
      .sort(small)
      .map((x, i, all) => {
        const inside = all.slice(0, i).filter((y) => y.a >= x.a && y.b <= x.b);
        return { ...x, grow: 11 * (inside.length + 1), inside };
      });
    const sums = tree
      .sums(parent)
      .flatMap((topic) => {
        const range = find(...topic.sums!);
        return range ? [{ topic, ...range }] : [];
      })
      .sort(small);
    return { areas, sums };
  };
  const areaMarks = (block: Block, area: Area, rect: Rect, color: string) => {
    const { l, t, r, b } = rect;
    const own = area.color ?? color;
    block.areas.push({ id: area.id, rect });
    block.back.push({
      type: "path",
      d: outline("round", r - l, b - t),
      fill: mix(own, 0.07),
      stroke: own,
      width: 1.6,
      dash: area.dash ?? "dashed",
      x: l,
      y: t,
    });
    if (!area.text) return;
    const text = area.text.replaceAll("\n", " ");
    block.back.push(
      {
        type: "path",
        d: outline("round", textWidth(text, titleSize) + 16, titleHigh - 3),
        fill: own,
        x: l,
        y: t,
      },
      {
        type: "text",
        text: [text],
        x: l + 8,
        middle: t + (titleHigh - 3) / 2,
        size: titleSize,
        color: "#ffffff",
        align: "left",
        face: {},
      },
    );
  };
  const areaRect = (inner: Rect[], grow: number, titled: boolean): Rect => {
    const { l, t, r, b } = union(inner);
    const top = titled ? titleHigh : 0;
    return { l: l - grow, t: t - grow - top, r: r + grow, b: b + grow };
  };
  const sumBlock = (parent: Block, topic: Topic, way: Way, i: number) =>
    make(
      topic,
      parent.level + 1,
      topic.color ?? palette[(i + 2) % palette.length],
      flat(way) ? way : "down",
      "",
    );
  /**
   * Lays children side by side, away from their parent. They get more room
   * where an area surrounds them or a sum needs it.
   */
  function fan(parent: Block, kids: Kid[], way: Way, gap: number) {
    const { areas, sums } = rangesOf(parent.topic.id, kids);
    const rects = kids.map(({ block }) => seen(way, block));
    const before = kids.map(() => 0);
    const after = kids.map(() => 0);
    for (const { area, a, b, grow } of areas) {
      const title = flat(way) && area.text ? titleHigh : 0;
      before[a] = Math.max(before[a], grow + title);
      after[b] = Math.max(after[b], grow);
    }
    const long = ({ u0, u1 }: Seen) => u1 - u0;
    const made = sums.map((sum, i) => {
      const block = sumBlock(parent, sum.topic, way, i);
      const own = seen(way, block);
      let size = -gap;
      for (let i = sum.a; i <= sum.b; i++)
        size += long(rects[i]) + gap + before[i] + after[i];
      const more = Math.max(0, long(own) - size) / 2;
      before[sum.a] += more;
      after[sum.b] += more;
      return { ...sum, block, own };
    });
    let cursor = 0;
    const laid = kids.map((kid, i): Laid => {
      const { u0, v0 } = rects[i];
      cursor += before[i];
      const u = cursor - u0;
      cursor += long(rects[i]) + after[i] + gap;
      return { kid, u, v: -v0 };
    });
    const world = laid.map(({ kid, u, v }) => {
      const { x, y } = point(way, u, v);
      return by(kid.block, x, y);
    });
    const boxes: { area: Area; rect: Rect; a: number; b: number }[] = [];
    for (const { area, a, b, inside } of areas) {
      const held = boxes.filter((x) => inside.some((y) => y.area === x.area));
      const inner = [...world.slice(a, b + 1), ...held.map((x) => x.rect)];
      boxes.push({ area, a, b, rect: areaRect(inner, 11, !!area.text) });
    }
    const tails: { rect: Seen; a: number; b: number }[] = [];
    const ends = made.map(({ block, own, a, b }) => {
      const within = <T extends { a: number; b: number }>(x: T) =>
        x.a >= a && x.b <= b;
      const all = [
        ...world.slice(a, b + 1).map((x) => seen(way, x)),
        ...boxes.filter(within).map((x) => seen(way, x.rect)),
        ...tails.filter(within).map((x) => x.rect),
      ];
      const u0 = Math.min(...all.map((x) => x.u0));
      const u1 = Math.max(...all.map((x) => x.u1));
      const from = Math.max(...all.map((x) => x.v1)) + 8;
      const tip = (u0 + u1) / 2;
      const [u, v] = [tip - touch(block, way), from + 24 - own.v0];
      tails.push({
        a,
        b,
        rect: { u0: u + own.u0, u1: u + own.u1, v0: from, v1: v + own.v1 },
      });
      return { block, u, v, u0, u1, tip, from };
    });
    const everything = [
      ...world.map((x) => seen(way, x)),
      ...boxes.map((x) => seen(way, x.rect)),
      ...tails.map((x) => x.rect),
    ];
    const least = Math.min(...everything.map((x) => x.v0));
    const put = (du: number, dv: number) => {
      for (const x of laid) {
        x.u += du;
        x.v += dv;
        const at = point(way, x.u, x.v);
        hang(parent, x.kid.block, at.x, at.y);
      }
      const move = point(way, du, dv);
      for (const { area, rect, a } of boxes) {
        const moved = by(rect, move.x, move.y);
        areaMarks(parent, area, moved, kids[a].block.style.branch);
        include(parent, moved);
      }
      for (const { block, u, v, u0, u1, tip, from } of ends) {
        const at = point(way, u + du, v + dv);
        const { branch } = block.style;
        parent.lines.push(
          brace(
            way,
            [u0 + du, u1 + du],
            tip + du,
            from + 18 + dv,
            from + dv,
            branch,
          ),
        );
        hang(parent, block, at.x, at.y);
      }
    };
    return { laid, least, long: cursor - gap, put };
  }
  /** Areas and sums of arrangements that keep no room for them. */
  function around(parent: Block, kids: Kid[], way: Way) {
    const { areas, sums } = rangesOf(parent.topic.id, kids);
    const place = new Map(
      parent.kids.map(({ block, x, y }) => [block, by(block, x, y)]),
    );
    const world = kids.map(({ block }) => place.get(block)!);
    for (const { area, a, b, grow } of areas) {
      const rect = areaRect(world.slice(a, b + 1), grow, !!area.text);
      areaMarks(parent, area, rect, kids[a].block.style.branch);
      include(parent, rect);
    }
    sums.forEach(({ topic, a, b }, i) => {
      const block = sumBlock(parent, topic, way, i);
      const own = seen(way, block);
      const all = world.slice(a, b + 1).map((x) => seen(way, x));
      const u0 = Math.min(...all.map((x) => x.u0));
      const u1 = Math.max(...all.map((x) => x.u1));
      const from = seen(way, parent).v1 + 8;
      const tip = (u0 + u1) / 2;
      const { branch } = block.style;
      parent.lines.push(brace(way, [u0, u1], tip, from + 18, from, branch));
      const at = point(way, tip - touch(block, way), from + 24 - own.v0);
      hang(parent, block, at.x, at.y);
    });
  }
  const childrenOf = (
    topic: Topic,
    level: number,
    branch: string,
    number: string,
    structure: (i: number) => Inner,
    extra: (topic: Topic, i: number, color: string) => number = () => 0,
    kids = tree.kids(topic.id),
    away?: Way,
  ): Kid[] => {
    const all = tree.kids(topic.id);
    const places =
      kids === all ? undefined : new Map(all.map((kid, i) => [kid, i]));
    return kids.map((kid, i) => {
      const place = places ? (places.get(kid) ?? -1) : i;
      const color = colorOf(kid, level + 1, place, branch);
      const own = numbered(number, place);
      return {
        topic: kid,
        block: make(
          kid,
          level + 1,
          color,
          structure(i),
          own,
          extra(kid, i, color),
          away,
        ),
      };
    });
  };
  const numbered = (number: string, i: number) =>
    mind.numbered ? (number ? number + "." : "") + (i + 1) : "";

  /** A topic with everything below it, taken from before when it is the same. */
  function make(
    topic: Topic,
    level: number,
    branch: string,
    given: Inner,
    number: string,
    /** Pushes the children further away. */
    extra = 0,
    /** Where it leads to from its parent. Nothing leads to the first topics. */
    away: Way | null = awayOf(given),
  ): Block {
    const key = `${stampOf(topic)}|${level}|${branch}|${given}|${number}|${extra}|${away}|${topic === root}|${look}`;
    const memo = memoOf(topic);
    if (memo.block && memo.key === key) return memo.block as Block;
    const block = arrange(topic, level, branch, given, number, extra, away);
    block.lines = joined(block.lines);
    memo.key = key;
    memo.block = block;
    return block;
  }
  function arrange(
    topic: Topic,
    level: number,
    branch: string,
    given: Inner,
    number: string,
    extra: number,
    from: Way | null,
  ): Block {
    const wanted: Inner = topic.structure ?? given;
    const structure = (from && turned[from][wanted]) ?? wanted;
    const kids = tree.kids(topic.id);
    const block = leaf(topic, level, branch, number);
    const { w, h, content } = block;
    block.way = ways[structure] ?? "right";
    if (!kids.length) return block;
    const v = { right: w, left: 0, down: h, up: 0 }[block.way];
    const fold = point(block.way, touch(block, block.way), v + 11);
    block.fold = fold;
    if (topic.folded && topic !== root) {
      include(block, by({ l: -9, t: -9, r: 9, b: 9 }, fold.x, fold.y));
      return block;
    }
    const next = (to: Inner) =>
      childrenOf(topic, level, branch, number, () => to);
    const wide = level ? 34 : 58;
    const away = wide * tight + extra;
    const gap = (level ? 9 : 22) * tight;
    // A filled topic hides where its lines start.
    const inside = level ? 0 : block.style.fill ? w / 2 : 0;

    const sideways = (way: Way, kids: Kid[], braced = false) => {
      if (!kids.length) return;
      const near = { right: w, left: 0, down: h, up: 0 }[way];
      const { laid, least, put } = fan(
        block,
        kids,
        way,
        flat(way) ? gap : (level ? 18 : 30) * tight,
      );
      const start = touch(block, way);
      const at = laid.map(({ kid, u }) => u + touch(kid.block, way));
      const reach = braced ? away * 0.55 + 22 : away;
      const du = start - (at[0] + at.at(-1)!) / 2;
      const dv = near + reach - least;
      put(du, dv);
      if (braced) {
        const ends = laid.map(({ kid, u }) => {
          const own = seen(way, { ...kid.block, t: 0, b: kid.block.h });
          return [u + own.u0, u + own.u1];
        });
        const mark = brace(
          way,
          [ends[0][0], ends.at(-1)![1]],
          start,
          near + 5,
          near + reach - 6,
          block.style.branch,
        );
        return void block.lines.push(mark);
      }
      const half = flat(way) ? inside : inside && h / 2;
      laid.forEach(({ kid, u, v }) => {
        // What hangs below a topic is in the way of a line from there.
        const hanging = way === "up" && kid.block.way === "down";
        const { w, h } = kid.block;
        const own = seen(way, hanging ? kid.block : { l: 0, t: 0, r: w, b: h });
        block.lines.push(
          lineOf(
            line,
            way,
            [start, near - half],
            [u + touch(kid.block, way), v + own.v0],
            near + (away - extra) / 2 + extra,
            near + away,
            kid.block.style.branch,
            thick(level + 1),
          ),
        );
      });
    };
    /** Children below each other, a little further in. */
    const list = (way: "right" | "left", up = false) => {
      const kids = next(way === "right" ? "list" : "listLeft");
      const { laid, least, long, put } = fan(block, kids, way, gap);
      const over = up ? content.over : 0;
      const inset = (level ? 26 : 34) * tight + 4;
      const near = way === "right" ? 0 : -w;
      const space = 14 * tight + extra;
      put(up ? -space - long - over : h + space, near + inset - least);
      const at = near + Math.min(12, w / 4);
      const from = up ? 0 : h;
      for (const { kid, u, v } of laid) {
        const own = seen(way, { l: 0, t: 0, r: kid.block.w, b: kid.block.h });
        const to = u + touch(kid.block, way);
        const round = line === "elbow" || line === "straight" ? 0 : 9;
        const back = up ? round : -round;
        const d =
          `M${p(point(way, from, at))}L${p(point(way, to + back, at))}` +
          (round
            ? `Q${p(point(way, to, at))} ${p(point(way, to, at + round))}`
            : "") +
          `L${p(point(way, to, v + own.v0))}`;
        const stroke = kid.block.style.branch;
        block.lines.push({ type: "path", d, stroke, width: 2 });
      }
    };
    /** How far the largest child reaches from the middle of its siblings. */
    const evened = (side: "width" | "height") => {
      const all = kids.map((kid, i) => {
        const color = colorOf(kid, level + 1, i, branch);
        return leaf(kid, level + 1, color, numbered(number, i)).content;
      });
      const most = Math.max(...all.map((x) => x[side]));
      // Remarks of the neighbours stand above the road.
      const over = Math.max(...all.map((x) => x.over));
      return (_: Topic, i: number) =>
        (most - all[i][side]) / 2 +
        (side === "height" && i % 2 === 0 ? over - all[i].over : 0);
    };
    switch (structure) {
      case "balanced": {
        const { right, left } = sides(kids);
        const some = (way: "right" | "left", kids: Topic[]) =>
          sideways(
            way,
            childrenOf(
              topic,
              level,
              branch,
              number,
              () => way,
              undefined,
              kids,
            ),
          );
        some("right", right);
        some("left", left);
        break;
      }
      case "right":
      case "left":
        sideways(structure, next(structure));
        break;
      case "brace":
        sideways("right", next("brace"), true);
        break;
      case "braceLeft":
        sideways("left", next("braceLeft"), true);
        break;
      case "down":
      case "up":
        sideways(structure, next(structure));
        break;
      case "tree":
      case "treeLeft": {
        if (level) list(structure === "tree" ? "right" : "left");
        else sideways("down", next(structure));
        break;
      }
      case "list":
        list("right");
        break;
      case "listLeft":
        list("left");
        break;
      case "listUp":
        list("right", true);
        break;
      case "listUpLeft":
        list("left", true);
        break;
      case "roadmap":
      case "roadmapLeft": {
        const way = structure === "roadmap" ? "right" : "left";
        const kids = childrenOf(
          topic,
          level,
          branch,
          number,
          (i) =>
            way === "right"
              ? i % 2
                ? "list"
                : "listUp"
              : i % 2
                ? "listLeft"
                : "listUpLeft",
          evened("height"),
        );
        // Counted along the road, from the near edge of each topic.
        const start = way === "right" ? w : 0;
        let x = start + 40 * tight;
        const free = [x, x];
        const gaps: [number, number][] = [];
        kids.forEach(({ topic, block: kid }, i) => {
          const side = i % 2;
          const edge = way === "right" ? 0 : kid.w;
          const { v0, v1 } = seen(way, by(kid, -edge, 0));
          // An arrangement of its own may need both sides of the road.
          const own = !!topic.structure && kid.kids.length > 0;
          x = Math.max(x, ...(own ? free : [free[side]])) - Math.min(0, v0);
          hang(
            block,
            kid,
            (way === "right" ? x : -x) - edge,
            h / 2 - kid.h / 2,
          );
          pause(gaps, kid, x, own && flat(kid.way) ? v1 : kid.w);
          free[side] = x + v1 + 18 * tight;
          x += (own ? v1 : kid.w) + 26 * tight;
          if (own) free.fill(x);
        });
        axis(way, start, x + 6, gaps);
        around(block, kids, "down");
        break;
      }
      case "roadmapDown": {
        const kids = childrenOf(
          topic,
          level,
          branch,
          number,
          (i) => (i % 2 ? "left" : "right"),
          evened("width"),
          undefined,
          "down",
        );
        let y = h + 34 * tight;
        const free = [y, y];
        const gaps: [number, number][] = [];
        kids.forEach(({ topic, block: kid }, i) => {
          const side = i % 2;
          const own = !!topic.structure && kid.kids.length > 0;
          y = own
            ? Math.max(y, ...free) - kid.t
            : Math.max(y + kid.content.over, free[side] - kid.t);
          hang(block, kid, w / 2 - kid.w / 2, y);
          pause(gaps, kid, y, own && !flat(kid.way) ? kid.b : kid.h);
          free[side] = y + kid.b + 14 * tight;
          y += (own ? kid.b : kid.h) + 22 * tight;
          if (own) free.fill(y);
        });
        axis("down", h, y + 6, gaps);
        around(block, kids, "right");
        break;
      }
      case "cause":
      case "causeLeft":
        bones(structure === "cause" ? "right" : "left");
        break;
      case "table":
        table();
        break;
      case "grid":
        matrix();
        break;
    }
    return block;

    /** A road goes behind filled topics, but it leaves room for bare words. */
    function pause(
      gaps: [number, number][],
      { style, kids, w, h, way }: Block,
      from: number,
      long: number,
    ) {
      const size = flat(block.way) ? w : h;
      if (!style.fill) gaps.push([from, from + long]);
      else if (long > size && kids.length)
        gaps.push([from + size, from + long]);
    }
    /** The line of a road, with an arrow at its end. */
    function axis(
      way: Way,
      from: number,
      to: number,
      gaps: [number, number][],
    ) {
      const u = flat(way) ? h / 2 : w / 2;
      const at = (u: number, v: number) => p(point(way, u, v));
      const color = level ? branch : theme.color;
      block.lines.push(
        {
          type: "path",
          d: [from, ...gaps.flat(), to]
            .map((v, i) => (i % 2 ? "L" : "M") + at(u, v))
            .join(""),
          stroke: color,
          width: 4,
        },
        {
          type: "path",
          d: `M${at(u - 9, to)}L${at(u, to + 13)}L${at(u + 9, to)}Z`,
          fill: color,
        },
      );
      const end = { u0: u - 9, u1: u + 9, v0: from, v1: to + 14 };
      include(block, rectOf(way, end));
    }
    /** Causes lead to the center like the bones of a fish. */
    function bones(way: "right" | "left") {
      const lean = 0.45;
      const sign = way === "right" ? 1 : -1;
      const start = way === "right" ? w : 0;
      const spine = h / 2;
      const kids = childrenOf(topic, level, branch, number, () => "right").map(
        ({ topic: kid }, i): Kid => {
          const color = colorOf(kid, level + 1, i, branch);
          const own = numbered(number, i);
          const bone = leaf(kid, level + 1, color, own);
          bone.way = way;
          const subs = kid.folded
            ? []
            : childrenOf(kid, level + 1, color, own, () => way);
          const up = i % 2 === 0;
          const down = (y: number) => (up ? bone.h + y : -y);
          // The foot lies on the spine, and the bone leads up to the topic.
          const each = 10 * tight;
          const room = subs.reduce(
            (sum, { block: { t, b } }) => sum + b - t + each,
            22 * tight + (up ? 0 : bone.content.over),
          );
          const foot = {
            x: bone.w / 2 - sign * room * lean,
            y: down(room),
          };
          const xAt = (y: number) =>
            foot.x + sign * Math.abs(y - foot.y) * lean;
          let y = up ? bone.h + 10 * tight : -room + 10 * tight;
          for (const { block: sub } of subs) {
            const top = y - sub.t;
            const far = Math.max(sign * xAt(y), sign * xAt(y + sub.b - sub.t));
            const near = far + 12;
            const x = way === "right" ? near - sub.l : -near - sub.r;
            hang(bone, sub, x, top);
            const at = top + touch(sub, way);
            const edge = way === "right" ? x : x + sub.w;
            bone.lines.push({
              type: "path",
              d: `M${p({ x: xAt(at), y: at })}L${p({ x: edge, y: at })}`,
              stroke: color,
              width: 2,
            });
            y += sub.b - sub.t + each;
          }
          around(bone, subs, way);
          bone.lines.unshift({
            type: "path",
            d: `M${p(foot)}L${p({ x: bone.w / 2, y: down(0) })}`,
            stroke: color,
            width: 3,
          });
          if (tree.kids(kid.id).length) {
            bone.fold = {
              x: way === "right" ? bone.w + 11 : -11,
              y: bone.h / 2,
            };
            if (kid.folded)
              include(
                bone,
                by({ l: -9, t: -9, r: 9, b: 9 }, bone.fold.x, bone.fold.y),
              );
          }
          bone.foot = foot;
          return { topic: kid, block: bone };
        },
      );
      const free = [30, 30].map((x) => x * tight);
      let last = 0;
      kids.forEach(({ block: bone }, i) => {
        const side = i % 2;
        const foot = bone.foot!;
        const { v0, v1 } = seen(way, by(bone, -foot.x, 0));
        last = Math.max(last + 22 * tight, free[side] - v0);
        hang(block, bone, start + sign * last - foot.x, spine - foot.y);
        free[side] = last + v1 + 20 * tight;
      });
      const end = start + sign * (last + 34);
      const color = level ? branch : theme.color;
      block.lines.unshift({
        type: "path",
        d: `M${p({ x: start, y: spine })}L${p({ x: end, y: spine })}`,
        stroke: color,
        width: 5,
      });
      include(block, {
        l: Math.min(start, end),
        r: Math.max(start, end),
        t: spine - 3,
        b: spine + 3,
      });
      around(block, kids, "down");
    }
    /** Every level is a column, and a topic is as high as what it holds. */
    function table() {
      type Row = {
        topic: Topic;
        level: number;
        color: string;
        number: string;
        rows: Row[];
        high: number;
      };
      const columns: number[] = [];
      const read = (
        parent: Topic,
        level: number,
        above: string,
        number: string,
      ): Row[] =>
        [
          ...tree.kids(parent.id),
          ...(level > block.level + 1 ? tree.sums(parent.id) : []),
        ].map((topic, i) => {
          const color = colorOf(topic, level, i, above);
          const own = numbered(number, i);
          const cell = leaf(topic, level, color, own, { width: 0, height: 0 });
          const depth = level - block.level - 1;
          columns[depth] = Math.max(columns[depth] ?? 60, cell.w + 12);
          const rows = topic.folded ? [] : read(topic, level + 1, color, own);
          const held = rows.reduce((sum, x) => sum + x.high, 0);
          return {
            topic,
            level,
            color,
            number: own,
            rows,
            high: Math.max(cell.h + 8, held),
          };
        });
      const rows = read(topic, level + 1, branch, number);
      const all = columns.reduce((sum, x) => sum + x, 0);
      if (all < w) columns[columns.length - 1] += w - all;
      const width = Math.max(all, w);
      const kids: Kid[] = [];
      const lay = (row: Row, x: number, y: number, high: number) => {
        const depth = row.level - level - 1;
        const last = !row.rows.length;
        const cell = leaf(row.topic, row.level, row.color, row.number, {
          width: last ? width - x : columns[depth],
          height: high,
        });
        cell.way = "right";
        if (tree.kids(row.topic.id).length)
          cell.fold = { x: cell.w - 12, y: cell.h / 2 };
        hang(block, cell, x, y);
        if (row.level === level + 1)
          kids.push({ topic: row.topic, block: cell });
        const held = row.rows.reduce((sum, x) => sum + x.high, 0);
        let top = y;
        for (const next of row.rows) {
          const share = next.high + (high - held) / row.rows.length;
          lay(next, x + columns[depth], top, share);
          top += share;
        }
      };
      Object.assign(
        block,
        leaf(topic, level, branch, number, { width, height: h + 8 }),
        { way: "down" },
      );
      let y = block.h;
      for (const row of rows) {
        lay(row, 0, y, row.high);
        y += row.high;
      }
      around(block, kids, "right");
    }
    /** Main topics are rows. Children with the same label share a column. */
    function matrix() {
      const rows = tree.kids(topic.id).map((row, i) => {
        const color = colorOf(row, level + 1, i, branch);
        const own = numbered(number, i);
        const head = leaf(row, level + 1, color, own, { width: 0, height: 0 });
        const cells = row.folded
          ? []
          : childrenOf(row, level + 1, color, own, () => "list", undefined, [
              ...tree.kids(row.id),
              ...tree.sums(row.id),
            ]);
        return { row, color, own, head, cells };
      });
      const labelled = rows.some(({ cells }) =>
        cells.some((x) => x.topic.labels?.length),
      );
      const names: string[] = [];
      const columnOf = ({ topic }: Kid, i: number) => {
        const name = labelled ? (topic.labels?.[0] ?? "") : String(i);
        const known = names.indexOf(name);
        return known < 0 ? names.push(name) - 1 : known;
      };
      const pad = 10;
      const placed = rows.map((row) => {
        const columns: Kid[][] = [];
        row.cells.forEach((cell, i) =>
          (columns[columnOf(cell, i)] ??= []).push(cell),
        );
        return { ...row, columns };
      });
      const first = Math.max(...rows.map(({ head }) => head.w)) + 12;
      const widths = names.map((name, i) =>
        Math.max(
          70,
          labelled ? textWidth(name, 13, { bold: true }) + pad * 2 : 0,
          ...placed.flatMap(({ columns }) =>
            (columns[i] ?? []).map((x) => x.block.r - x.block.l + pad * 2),
          ),
        ),
      );
      const all = first + widths.reduce((sum, x) => sum + x, 0);
      if (all < w && widths.length) widths[widths.length - 1] += w - all;
      const width = Math.max(all, w);
      Object.assign(
        block,
        leaf(topic, level, branch, number, { width, height: h + 8 }),
        { way: "down" },
      );
      let y = block.h;
      const rules: string[] = [];
      if (labelled) {
        let x = first;
        names.forEach((name, i) => {
          block.lines.push({
            type: "text",
            text: [name],
            x: x + widths[i] / 2,
            middle: y + 15,
            size: 13,
            color: "#17302a",
            align: "center",
            face: { bold: true },
          });
          x += widths[i];
        });
        y += 30;
        rules.push(`M0 ${n(y)}H${n(width)}`);
      }
      const top = block.h;
      const kids: Kid[] = [];
      for (const { row, color, own, head, columns } of placed) {
        const highs = names.map((_, i) =>
          (columns[i] ?? []).reduce(
            (sum, { block: { t, b } }) => sum + b - t + 6,
            -6,
          ),
        );
        const high = Math.max(
          head.h + 8,
          ...highs.map((x) => (x || 0) + pad * 2),
        );
        const cell = leaf(row, level + 1, color, own, {
          width: names.length ? first : width,
          height: high,
        });
        if (tree.kids(row.id).length)
          cell.fold = { x: cell.w - 12, y: cell.h / 2 };
        hang(block, cell, 0, y);
        kids.push({ topic: row, block: cell });
        let x = first;
        names.forEach((_, i) => {
          let at = y + pad;
          for (const { block: own } of columns[i] ?? []) {
            hang(block, own, x + pad - own.l, at - own.t);
            at += own.b - own.t + 6;
          }
          x += widths[i];
        });
        y += high;
        rules.push(`M0 ${n(y)}H${n(width)}`);
      }
      let x = first;
      for (const wide of widths) {
        rules.push(`M${n(x)} ${n(top)}V${n(y)}`);
        x += wide;
      }
      rules.push(`M0 ${n(top)}V${n(y)}M${n(width)} ${n(top)}V${n(y)}`);
      block.back.push({
        type: "path",
        d: rules.join(""),
        stroke: "#bccdc7",
        width: 1.2,
      });
      include(block, { l: 0, t: 0, r: width, b: y });
      around(block, kids, "right");
    }
  }
  /** Divides the main topics so that both sides hold about as much. */
  function sides(kids: Topic[]) {
    const count = (topic: Topic): number =>
      topic.folded
        ? 1
        : Math.max(
            1,
            tree.kids(topic.id).reduce((sum, x) => sum + count(x), 0),
          );
    const sizes = kids.map(count);
    const whole = sizes.reduce((a, b) => a + b, 0);
    let held = kids.reduce(
      (sum, x, i) => sum + (x.side === "right" ? sizes[i] : 0),
      0,
    );
    const right: Topic[] = [];
    const left: Topic[] = [];
    let full = false;
    kids.forEach((kid, i) => {
      let to = kid.side;
      if (!to) {
        // Half of a topic over the middle is still closer than leaving it out.
        full ||= held > 0 && held + sizes[i] / 2 > whole / 2;
        to = full ? "left" : "right";
        if (!full) held += sizes[i];
      }
      (to === "left" ? left : right).push(kid);
    });
    return { right, left };
  }

  const root = tree.get(mind.focus) ?? topics[0];
  const whole = root === topics[0];
  const first = make(
    root,
    0,
    root.color ?? theme.color,
    mind.structure,
    "",
    0,
    null,
  );
  const middle = { x: first.w / 2, y: first.h / 2 };
  const tops = [{ block: first, x: 0, y: 0 }];
  if (whole)
    tree.loose.forEach((topic, i) => {
      const color = colorOf(topic, 1, i + 3, theme.color);
      const block = make(topic, 1, color, mind.structure, "", 0, null);
      const { x, y } = topic.at ?? { x: 0, y: 0 };
      tops.push({ block, x: middle.x + x, y: middle.y + y });
    });

  // Everything gets its place on the map.
  const back: Group[] = [];
  const lines: Group[] = [];
  const front: Group[] = [];
  const nodes = new Map<number, Placed>();
  const areas: Layout["areas"] = [];
  const boxOf = ({ l, t, r, b }: Rect): Box => ({
    x: l,
    y: t,
    width: r - l,
    height: b - t,
  });
  const lay = (block: Block, x: number, y: number) => {
    const { topic, w, h, style, content, level, way, fold } = block;
    const whole = boxOf(by(block, x, y));
    if (block.back.length)
      back.push({ x, y, ink: { ...whole }, marks: block.back });
    if (block.lines.length)
      lines.push({ x, y, ink: { ...whole }, marks: block.lines });
    for (const { id, rect } of block.areas)
      areas.push({ id, box: boxOf(by(rect, x, y)) });
    const dx = (w - content.width) * shareBefore[topic.align ?? "center"];
    const dy = (h - content.height) * shareBefore[topic.vertical ?? "middle"];
    const paint = (): Mark[] => {
      const d = outline(style.shape, w, h);
      const marks: Mark[] = d
        ? [
            {
              type: "path",
              d,
              fill: style.shape === "line" ? undefined : style.fill,
              stroke: style.edge,
              width: 2,
            },
          ]
        : [];
      const moved =
        dx || dy
          ? content.marks.map((mark) =>
              mark.type === "text"
                ? { ...mark, x: mark.x + dx, middle: mark.middle + dy }
                : { ...mark, x: (mark.x ?? 0) + dx, y: (mark.y ?? 0) + dy },
            )
          : content.marks;
      const hidden = topic.folded && fold && topic !== root;
      const badge: Mark[] = hidden
        ? [
            {
              type: "path",
              d: "M0-9A9 9 0 1 1 0 9A9 9 0 1 1 0-9Z",
              fill: "#ffffff",
              stroke: style.branch,
              width: 1.8,
              ...fold,
            },
            {
              type: "text",
              text: [String(Math.min(999, count(topic.id)))],
              x: fold.x,
              middle: fold.y,
              size: 10,
              color: "#17302a",
              align: "center",
              face: { bold: true },
            },
          ]
        : [];
      return [...marks, ...moved, ...badge];
    };
    const wide = Math.max(w, content.over ? 260 : 0);
    front.push({
      x,
      y,
      topic: topic.id,
      ink: {
        x: x + w / 2 - wide / 2 - 22,
        y: y - content.over - 22,
        width: wide + 44,
        height: h + content.over + 44,
      },
      marks: (block.front ??= paint()),
    });
    nodes.set(topic.id, {
      topic,
      level,
      style,
      content,
      way,
      whole,
      x,
      y,
      width: w,
      height: h,
      dx,
      dy,
      ...(fold && { fold: { x: x + fold.x, y: y + fold.y } }),
    });
    for (const kid of block.kids) lay(kid.block, x + kid.x, y + kid.y);
  };
  function count(id: number): number {
    return tree.kids(id).reduce((sum, x) => sum + 1 + count(x.id), 0);
  }
  const inks: Box[] = [];
  for (const { block: made, x, y } of tops) {
    // Blocks are kept for the next time, so what is added goes to a copy.
    const block = {
      ...made,
      back: [...made.back],
      areas: [...made.areas],
    };
    for (const area of whole ? (areasBy.get(0) ?? []) : []) {
      if (area.from !== block.topic.id) continue;
      const rect = areaRect([block], 11, !!area.text);
      areaMarks(block, area, rect, block.style.branch);
      include(block, rect);
    }
    inks.push(boxOf(by(block, x, y)));
    lay(block, x, y);
  }

  const relations: Layout["relations"] = [];
  for (const relation of mind.relations ?? []) {
    const [from, to] = [nodes.get(relation.from), nodes.get(relation.to)];
    if (!from || !to) continue;
    const mid = (x: Placed) => ({
      x: x.x + x.width / 2,
      y: x.y + x.height / 2,
    });
    const [a, b] = [mid(from), mid(to)];
    const bend = relation.bend ?? {
      x: (b.y - a.y) * 0.22,
      y: (a.x - b.x) * 0.22,
    };
    const pull = {
      x: (a.x + b.x) / 2 + bend.x * 2,
      y: (a.y + b.y) / 2 + bend.y * 2,
    };
    const start = edgeOf(from, a, pull);
    const end = edgeOf(to, b, pull);
    const at = (t: number): Point => ({
      x: (1 - t) ** 2 * start.x + 2 * t * (1 - t) * pull.x + t * t * end.x,
      y: (1 - t) ** 2 * start.y + 2 * t * (1 - t) * pull.y + t * t * end.y,
    });
    const color = relation.color ?? "#5c6b67";
    const angle = Math.atan2(end.y - pull.y, end.x - pull.x);
    const wing = (by: number) =>
      p({
        x: end.x - 12 * Math.cos(angle + by),
        y: end.y - 12 * Math.sin(angle + by),
      });
    const points = Array.from({ length: 21 }, (_, i) => at(i / 20));
    const middle = at(0.5);
    const text = relation.text?.replaceAll("\n", " ");
    const box = boundsOf([
      ...points,
      ...(text
        ? cornersOf({
            x: middle.x - textWidth(text, 13) / 2,
            y: middle.y - 10,
            width: textWidth(text, 13),
            height: 20,
          })
        : []),
    ]);
    const ink = {
      x: box.x - 12,
      y: box.y - 12,
      width: box.width + 24,
      height: box.height + 24,
    };
    inks.push(ink);
    relations.push({ id: relation.id, points, middle });
    const dash = relation.dash ?? "dashed";
    const label: Mark[] = text
      ? [
          {
            type: "text",
            text: [text],
            x: middle.x,
            middle: middle.y,
            size: 13,
            color,
            align: "center",
            face: {},
            halo: true,
          },
        ]
      : [];
    front.push({
      x: 0,
      y: 0,
      ink,
      marks: [
        {
          type: "path",
          d: `M${p(start)}Q${p(pull)} ${p(end)}`,
          stroke: color,
          width: 2,
          ...(dash !== "solid" && { dash }),
        },
        {
          type: "path",
          d: `M${wing(0.42)}L${p(end)}L${wing(-0.42)}Z`,
          fill: color,
        },
        ...label,
      ],
    });
  }

  // The map starts at zero.
  const around_ = boundsOf(inks.flatMap(cornersOf));
  const [ox, oy] = [8 - around_.x, 8 - around_.y];
  const k = mind.scale ?? 1;
  const shift = <T extends Point>(x: T): T => {
    x.x += ox;
    x.y += oy;
    return x;
  };
  for (const node of nodes.values()) {
    shift(node);
    shift(node.whole);
    if (node.fold) shift(node.fold);
  }
  const groups = [...back, ...lines, ...front];
  for (const group of groups) {
    shift(group);
    shift(group.ink);
  }
  return {
    width: (around_.width + 16) * k,
    height: (around_.height + 16) * k,
    center: { x: (middle.x + ox) * k, y: (middle.y + oy) * k },
    groups,
    nodes,
    areas: areas.map(({ id, box }) => ({ id, box: shift(box) })),
    relations: relations.map(({ id, points, middle }) => ({
      id,
      points: points.map(shift),
      middle: shift(middle),
    })),
  };
}
/** Where a line from the middle of a box leaves it. */
function edgeOf({ x, y, width, height }: Box, from: Point, to: Point): Point {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const t = Math.min(
    dx ? (width / 2 + 4) / Math.abs(dx) : Infinity,
    dy ? (height / 2 + 4) / Math.abs(dy) : Infinity,
    1,
  );
  return { x: x + width / 2 + dx * t, y: y + height / 2 + dy * t };
}

const known = new WeakMap<
  readonly Topic[],
  { of: unknown[]; layout: Layout }
>();
const parts = (x: MindData) => [
  x.structure,
  x.theme,
  x.line,
  x.plain,
  x.compact,
  x.numbered,
  x.lined,
  x.font,
  x.scale,
  x.focus,
  x.areas,
  x.relations,
];
/** The places of all topics. Moving a map does not compute them again. */
export function layoutOf(mind: MindData) {
  const of = parts(mind);
  const last = known.get(mind.topics);
  if (last?.of.every((x, i) => x === of[i])) return last.layout;
  const layout = build(mind);
  known.set(mind.topics, { of, layout });
  return layout;
}
/** Measures again, such as when a font has arrived. */
export function forgetLayout({ topics }: MindData) {
  known.delete(topics);
  forgetTopics(topics);
}
/** Gives a map the box that its topics need. Its center stays in place. */
export function settled<T extends MindData & Box>(mind: T, before?: T): T {
  const { width, height, center } = layoutOf(mind);
  if (!before) return { ...mind, width, height };
  const was = layoutOf(before).center;
  return {
    ...mind,
    width,
    height,
    x: before.x + was.x - center.x,
    y: before.y + was.y - center.y,
  };
}
export type Spot =
  | { type: "topic" | "area" | "relation"; id: number }
  | { type: "sign"; id: number; kind: Content["signs"][number]["kind"] };
const holds = (box: Box, { x, y }: Point, slack = 0) =>
  x >= box.x - slack &&
  y >= box.y - slack &&
  x <= box.x + box.width + slack &&
  y <= box.y + box.height + slack;
/** What a point of the map means. The point is not scaled. */
export function spotOf(layout: Layout, at: Point, slack = 4): Spot | undefined {
  for (const node of layout.nodes.values()) {
    const { fold, topic } = node;
    if (fold && topic.folded && Math.hypot(fold.x - at.x, fold.y - at.y) < 13)
      return { type: "sign", id: topic.id, kind: "fold" };
    if (!holds(node, at)) continue;
    const local = { x: at.x - node.x - node.dx, y: at.y - node.y - node.dy };
    const sign = node.content.signs.find((x) => holds(x.box, local, 2));
    return sign
      ? { type: "sign", id: topic.id, kind: sign.kind }
      : { type: "topic", id: topic.id };
  }
  for (const { id, points, middle } of layout.relations) {
    if (Math.hypot(middle.x - at.x, middle.y - at.y) < 12)
      return { type: "relation", id };
    if (
      points.some((b, i) => {
        const a = points[i ? i - 1 : 0];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const long = dx * dx + dy * dy;
        const t = long
          ? Math.max(
              0,
              Math.min(1, ((at.x - a.x) * dx + (at.y - a.y) * dy) / long),
            )
          : 0;
        return Math.hypot(at.x - a.x - t * dx, at.y - a.y - t * dy) < slack + 3;
      })
    )
      return { type: "relation", id };
  }
  const inside = layout.areas
    .filter(({ box }) => holds(box, at))
    .sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
  return inside[0] && { type: "area", id: inside[0].id };
}
