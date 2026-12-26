import type { Topic, TopicShape } from "../../../../../packages/shared/mind";
import { mix } from "../colors";
import type { Box } from "../path";
import { lineHeight, textWidth, wrap, type Align, type Face } from "../text";
import { art, signs, type Style } from "./looks";

/** Something simple to paint. The board and saved files share these. */
export type Mark =
  | {
      type: "path";
      d: string;
      fill?: string;
      stroke?: string;
      width?: number;
      dash?: "dashed" | "dotted";
      x?: number;
      y?: number;
      /** How many times larger it is painted. */
      k?: number;
      /** Kept by the painter. */
      path?: Path2D;
    }
  | {
      type: "text";
      text: string[];
      x: number;
      middle: number;
      size: number;
      color: string;
      align: Align;
      face: Face;
      halo?: true;
      /** The words of the topic itself. */
      main?: true;
    }
  | {
      type: "icon";
      icon: string;
      color: string;
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | {
      type: "image";
      asset: string;
      x: number;
      y: number;
      width: number;
      height: number;
    };
export type SignKind = "fold" | keyof typeof signs;
/** What a topic holds, laid out from its own corner. */
export type Content = {
  width: number;
  height: number;
  /** The room of its remark, which stands above it. */
  over: number;
  marks: Mark[];
  signs: { kind: SignKind; box: Box }[];
  /** Where its words are, for the field that changes them. */
  words: Box & { align: Align };
};
/** Words that the page translates. */
export const mindWords = {
  time: (from?: string, to?: string) => [from, to].filter(Boolean).join(" – "),
};

const r = (x: number) => Math.round(x * 100) / 100;
export function outline(shape: TopicShape, w: number, h: number) {
  const rounded = (by: number) => {
    const c = r(Math.min(by, w / 2, h / 2));
    return `M${c} 0h${r(w - 2 * c)}q${c} 0 ${c} ${c}v${r(h - 2 * c)}q0 ${c}-${c} ${c}H${c}q-${c} 0-${c}-${c}V${c}q0-${c} ${c}-${c}z`;
  };
  const [cx, cy] = [r(w / 2), r(h / 2)];
  switch (shape) {
    case "round":
      return rounded(9);
    case "box":
      return rounded(2);
    case "pill":
      return `M${cy} 0H${r(w - cy)}A${cy} ${cy} 0 0 1 ${r(w - cy)} ${r(h)}H${cy}A${cy} ${cy} 0 0 1 ${cy} 0Z`;
    case "ellipse":
      return `M0 ${cy}A${cx} ${cy} 0 1 1 ${r(w)} ${cy}A${cx} ${cy} 0 1 1 0 ${cy}Z`;
    case "diamond":
      return `M${cx} 0L${r(w)} ${cy}L${cx} ${r(h)}L0 ${cy}Z`;
    case "hexagon": {
      const c = r(Math.min(h / 2, w / 4));
      return `M${c} 0H${r(w - c)}L${r(w)} ${cy}L${r(w - c)} ${r(h)}H${c}L0 ${cy}Z`;
    }
    case "line":
      return `M0 ${r(h)}H${r(w)}`;
    case "none":
      return "";
  }
}
/** A circle that fills up with what is done. */
function progress(done: number, color: string, size: number) {
  const k = size / 20;
  const ring = { type: "path", d: "M10 2a8 8 0 1 1 0 16a8 8 0 1 1 0-16Z", k };
  if (done >= 100)
    return [
      { ...ring, fill: "#1f8a5b" },
      {
        type: "path",
        d: "M6 10.4l2.8 2.8L14 7.400",
        k,
        stroke: "#ffffff",
        width: 2,
      },
    ] as Mark[];
  const angle = (done / 100) * 2 * Math.PI;
  const [x, y] = [10 + 5 * Math.sin(angle), 10 - 5 * Math.cos(angle)];
  return [
    { ...ring, fill: "#ffffff", stroke: color, width: 2 },
    ...(done > 0
      ? [
          {
            type: "path",
            d: `M10 10V5A5 5 0 ${done > 50 ? 1 : 0} 1 ${r(x)} ${r(y)}Z`,
            k,
            fill: color,
          },
        ]
      : []),
  ] as Mark[];
}
const at = (mark: Mark, x: number, y: number): Mark =>
  mark.type === "text"
    ? { ...mark, x: mark.x + x, middle: mark.middle + y }
    : { ...mark, x: (mark.x ?? 0) + x, y: (mark.y ?? 0) + y };
const muted = "#506460";

/** How much of the free room is before what is aligned. */
export const shareBefore = {
  ...{ left: 0, center: 0.5, right: 1 },
  ...{ top: 0, middle: 0.5, bottom: 1 },
};
const holdsMore = (x: Topic) =>
  !!(
    x.symbols?.length ||
    x.icon ||
    x.note ||
    x.href ||
    x.record ||
    x.from ||
    x.to ||
    x.assignee ||
    x.labels?.length ||
    x.image ||
    x.remark
  );
function build(
  topic: Topic,
  style: Style,
  number: string,
  done?: number,
): Content {
  const { size, font, bold, italic, px, py } = style;
  const face: Face = { font, bold, italic };
  const icon = r(size * 1.2);
  const gap = r(size * 0.35);
  const most = topic.width ?? style.most;
  const words = (number ? number + " " : "") + topic.text;
  const text = wrap(words, most, size, face);
  const wide = Math.max(
    size * (topic.text ? 0.5 : 3),
    ...text.map((x) => textWidth(x, size, face)),
    topic.width ?? 0,
  );
  const high = text.length * size * lineHeight;
  const { align = "center" } = topic;
  const part = shareBefore[align];
  // Most topics are words and nothing else.
  if (done === undefined && !holdsMore(topic) && words.trim()) {
    const middle = py + high / 2;
    const main: Mark = {
      type: "text",
      text,
      x: px + wide * part,
      middle,
      size,
      color: style.color,
      align,
      face,
      main: true,
    };
    return {
      width: wide + px * 2,
      height: high + py * 2,
      over: 0,
      marks: [main],
      signs: [],
      words: { x: px, y: middle - high / 2, width: wide, height: high, align },
    };
  }

  // The row with the words, and what stands before and after them.
  const before: { width: number; marks: Mark[] }[] = [];
  if (done !== undefined)
    before.push({
      width: icon,
      marks: progress(done, style.branch, icon),
    });
  for (const symbol of topic.symbols ?? [])
    before.push({
      width: icon,
      marks: art[symbol].map((x) => ({ type: "path", ...x, k: icon / 20 })),
    });
  if (topic.icon)
    before.push({
      width: icon * 1.35,
      marks: [
        {
          type: "icon",
          icon: topic.icon,
          color: style.color,
          x: 0,
          y: 0,
          width: icon * 1.35,
          height: icon * 1.35,
        },
      ],
    });
  const after = (["note", "link", "record"] as const).filter(
    (kind) => topic[kind === "link" ? "href" : kind],
  );
  const small = r(Math.max(14, size));
  const lead = before.reduce((sum, x) => sum + x.width + gap, 0);
  const row = lead + wide + after.length * (small + 3) + (after.length && gap);
  const rowHigh = Math.max(
    high,
    before.length ? icon : 0,
    topic.icon ? icon * 1.35 : 0,
  );

  // Below it: when and who, then the labels.
  const tiny = r(Math.max(10, size * 0.74));
  const facts = [
    (topic.from || topic.to) && mindWords.time(topic.from, topic.to),
    topic.assignee && "@" + topic.assignee,
  ].filter((x): x is string => !!x);
  const fact = facts.join("  ·  ");
  const factWide = fact ? textWidth(fact, tiny) : 0;
  const pills: { text: string; x: number; y: number; width: number }[] = [];
  const limit = Math.max(row, 160);
  let [x, y, pillsWide] = [0, 0, 0];
  for (const label of topic.labels ?? []) {
    const width = textWidth(label, tiny) + tiny * 1.2;
    if (x && x + width > limit) [x, y] = [0, y + tiny * 1.9];
    pills.push({ text: label, x, y, width });
    x += width + 4;
    pillsWide = Math.max(pillsWide, x - 4);
  }
  const { image } = topic;
  const inner = Math.max(row, factWide, pillsWide, image?.width ?? 0);
  const place = (width: number) => px + (inner - width) * part;

  const marks: Mark[] = [];
  let top = py;
  if (image) {
    marks.push({
      type: "image",
      asset: image.asset,
      x: place(image.width),
      y: top,
      width: image.width,
      height: image.height,
    });
    top += image.height + size * 0.4;
  }
  let left = place(row);
  const middle = top + rowHigh / 2;
  for (const { width, marks: own } of before) {
    const [first] = own;
    const height = first.type === "icon" ? first.height : icon;
    marks.push(...own.map((x) => at(x, left, middle - height / 2)));
    left += width + gap;
  }
  if (words.trim())
    marks.push({
      type: "text",
      text,
      x: left + wide * part,
      middle,
      size,
      color: style.color,
      align,
      face,
      main: true,
    });
  const field = {
    x: left,
    y: middle - high / 2,
    width: wide,
    height: high,
    align,
  };
  left += wide + gap;
  const found: Content["signs"] = [];
  for (const kind of after) {
    const box = { x: left, y: middle - small / 2, width: small, height: small };
    marks.push({
      type: "path",
      d: signs[kind],
      stroke: style.color,
      width: 1.7,
      ...{ x: box.x, y: box.y, k: small / 20 },
    });
    found.push({ kind, box });
    left += small + 3;
  }
  top += rowHigh;
  if (fact) {
    top += size * 0.3;
    marks.push({
      type: "text",
      text: [fact],
      x: place(factWide),
      middle: top + (tiny * lineHeight) / 2,
      size: tiny,
      color: style.fill ? style.color : muted,
      align: "left",
      face: {},
    });
    top += tiny * lineHeight;
  }
  if (pills.length) {
    top += size * 0.35;
    const start = place(pillsWide);
    for (const { text, x, y, width } of pills) {
      const height = tiny * 1.6;
      marks.push({
        type: "path",
        d: outline("pill", width, height),
        fill: mix(style.branch, 0.16),
        x: start + x,
        y: top + y,
      });
      marks.push({
        type: "text",
        text: [text],
        x: start + x + width / 2,
        middle: top + y + height / 2,
        size: tiny,
        color: "#17302a",
        align: "center",
        face: {},
      });
    }
    top += y + tiny * 1.6;
  }
  const width = inner + px * 2;
  const height = top + py;

  let over = 0;
  if (topic.remark) {
    const lines = wrap(topic.remark, 220, 13);
    const wide = Math.max(30, ...lines.map((x) => textWidth(x, 13))) + 20;
    const high = lines.length * 13 * lineHeight + 12;
    over = high + 10;
    const x = width / 2 - wide / 2;
    marks.push(
      {
        type: "path",
        d: outline("round", wide, high),
        fill: "#fff1c2",
        stroke: "#d9b84a",
        width: 1.2,
        x,
        y: -over,
      },
      {
        type: "path",
        d: "M-6 0L0 8L6 0",
        fill: "#fff1c2",
        stroke: "#d9b84a",
        width: 1.2,
        x: width / 2,
        y: -over + high,
      },
      {
        type: "text",
        text: lines,
        x: width / 2,
        middle: -over + high / 2,
        size: 13,
        color: "#4a3500",
        align: "center",
        face: {},
      },
    );
  }
  return { width, height, over, marks, signs: found, words: field };
}
/**
 * What was computed for a topic. Topics never change, so it can be used again.
 * There is one record for each, because many weak references slow down cleaning
 * the memory.
 */
export type Memo = {
  style?: Style;
  number?: string;
  done?: number;
  content?: Content;
  /** For the arrangement. */
  stamp: number;
  of: unknown[];
  key: string;
  block?: unknown;
};
const memos = new WeakMap<Topic, Memo>();
export function memoOf(topic: Topic) {
  let memo = memos.get(topic);
  if (!memo) memos.set(topic, (memo = { stamp: 0, of: [], key: "" }));
  return memo;
}
export function contentOf(
  topic: Topic,
  style: Style,
  number: string,
  done?: number,
) {
  const memo = memoOf(topic);
  const { content } = memo;
  if (
    content &&
    memo.style === style &&
    memo.number === number &&
    memo.done === done
  )
    return content;
  memo.style = style;
  memo.number = number;
  memo.done = done;
  return (memo.content = build(topic, style, number, done));
}
export const forgetTopics = (topics: readonly Topic[]) =>
  topics.forEach((x) => memos.delete(x));
