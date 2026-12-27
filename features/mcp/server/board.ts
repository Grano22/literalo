import type { Reaction } from "../../../packages/shared";
import {
  boardFile,
  keptIn,
  type Boxed,
  type Of,
  type Piece,
} from "../../../packages/shared/board";
import {
  branchOf,
  detailsOf,
  outlineOf,
  treeOf,
  type Tree,
} from "../../../packages/shared/mind";
import {
  markdownRow,
  isTitle,
  spansOf,
  textsOf,
  wordsOfTable,
} from "../../../packages/shared/table";

// Tells agents what a board means. How it looks stays out, because it costs
// many letters and says little.

/** How many different boards stay read, because agents ask page by page. */
const mostKept = 8;
const kept = new Map<string, Piece[] | undefined>();
/** The objects of a file with this hash, or nothing when it is no board. */
export function piecesOf(hash: string, bytes: Uint8Array) {
  if (kept.has(hash)) return kept.get(hash);
  let pieces: Piece[] | undefined;
  try {
    pieces = boardFile.parse(keptIn(new TextDecoder().decode(bytes))).pieces;
  } catch {}
  if (kept.size >= mostKept) kept.delete(kept.keys().next().value!);
  kept.set(hash, pieces);
  return pieces;
}

type Table = Of<"table">;
export type Question = {
  types?: Piece["type"][];
  query?: string;
  /** Only what lies in this frame. */
  frame?: number;
  /** Only the topics of this mind map and those below a topic, or all rows of this table. */
  map?: number;
  topic?: number;
  depth?: number;
  places?: boolean;
  reactions?: Reaction[];
};
type Frame = Of<"frame">;

const line = (text = "") => text.replace(/\s*\n\s*/g, " / ").trim();
const quoted = (text: string) => "“" + line(text) + "”";
/** The last part of names such as Basic/Diamond. */
const last = (name = "") => name.split(/[/:]/).at(-1)!;
function textOf(piece: Piece) {
  if (piece.type === "mind") return piece.topics[0].text;
  return piece.text?.trim() ?? "";
}
/** What it is, such as "Diamond" or "card task". */
function kindOf(piece: Piece) {
  switch (piece.type) {
    case "shape":
      return piece.figure ? last(piece.figure) : "drawing";
    case "card":
      return "card " + piece.kind;
    case "icon":
      return "icon " + last(piece.icon);
    case "ui":
      return "component " + piece.component;
    case "mind":
      return "mind map";
    case "table":
      return `table ${piece.rows.length}×${piece.columns.length}`;
    case "pad":
      return "stack of notes";
    case "pdf":
      return "document";
    default:
      return piece.type;
  }
}
/** The smallest frame around the middle of each object. */
function framesOf(pieces: Piece[]) {
  const frames = pieces
    .filter((x): x is Frame => x.type === "frame")
    .sort((a, b) => a.width * a.height - b.width * b.height);
  const found = new Map<number, Frame>();
  for (const piece of pieces) {
    if (piece.type === "link") continue;
    const x = piece.x + piece.width / 2;
    const y = piece.y + piece.height / 2;
    const frame = frames.find(
      (it) =>
        it.id !== piece.id &&
        it.width * it.height > piece.width * piece.height &&
        x >= it.x &&
        x <= it.x + it.width &&
        y >= it.y &&
        y <= it.y + it.height,
    );
    if (frame) found.set(piece.id, frame);
  }
  return found;
}
/** Row by row from the top left, like a person reads. */
function inOrder<T extends Boxed>(pieces: T[]) {
  const rows: T[][] = [];
  for (const piece of [...pieces].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const [first] = rows.at(-1) ?? [];
    if (first && piece.y < first.y + first.height / 2) rows.at(-1)!.push(piece);
    else rows.push([piece]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
}
const has = (query: string | undefined, ...texts: (string | undefined)[]) =>
  !query || texts.some((x) => x?.toLowerCase().includes(query));
function matches(piece: Piece, query?: string) {
  if (!query) return true;
  if (piece.type === "mind") return found(piece, query).length > 0;
  const more =
    piece.type === "card"
      ? [
          piece.body,
          piece.status,
          piece.assignee,
          piece.owner,
          ...(piece.tags ?? []),
        ]
      : piece.type === "pad"
        ? piece.notes
        : piece.type === "table"
          ? wordsOfTable(piece)
          : [];
  if (piece.type === "link") return has(query, piece.text, kindOf(piece));
  const labels = (piece.labels ?? []).map((x) => x.text);
  const { text, href, author } = piece;
  return has(query, text, kindOf(piece), href, author, ...labels, ...more);
}
const found = ({ topics }: Of<"mind">, query: string) =>
  topics.filter(({ text, note, remark, labels, assignee, href }) =>
    has(query, text, note, remark, assignee, href, ...(labels ?? [])),
  );
/** How many rows are shown until a table is asked for by itself. */
const fewRows = 20;
/** The rows with their numbers. A search keeps those that match. */
function pickRows(table: Table, { map }: Question, query?: string) {
  const merged = spansOf(table).list;
  const all = table.rows.map((row, i) => ({
    number: i + 1,
    title: isTitle(table, i),
    merged: merged
      .filter((x) => x.row === i)
      .map(({ column, down, across }) => ({
        ...{ column: column + 1, rows: down, columns: across },
      })),
    texts: textsOf(row, table.columns.length),
  }));
  const head = table.head ? all.shift() : undefined;
  const fits = all.filter(({ texts }) => has(query, ...texts));
  // The search may have meant the table itself, such as one of its labels.
  const rows = fits.length ? fits : all;
  const shown = map === undefined ? rows.slice(0, fewRows) : rows;
  return { head, rows: shown, more: rows.length - shown.length };
}
/** A table as Markdown. Titles between its rows are set apart. */
function tableRows(table: Table, ask: Question, query?: string) {
  const { head, rows, more } = pickRows(table, ask, query);
  const lines = head
    ? [markdownRow(head.texts), "|" + " --- |".repeat(table.columns.length)]
    : [];
  for (const { title, texts } of rows)
    lines.push(title ? `| — ${line(texts[0])} —` : markdownRow(texts));
  const span = (name: string, from: number, count: number) =>
    count > 1 ? `${name}s ${from}–${from + count - 1}` : `${name} ${from}`;
  for (const { title, number, merged } of head ? [head, ...rows] : rows)
    for (const { column, rows, columns } of title ? [] : merged)
      lines.push(
        `(one cell: ${span("row", number, rows)}, ${span("column", column, columns)})`,
      );
  if (more)
    lines.push(`(${more} more rows, ask with map ${table.id} to read all)`);
  return lines;
}
/** Which cells are one, for tables that have such cells. */
function mergedOf(rows: ReturnType<typeof pickRows>["rows"]) {
  const all = rows.flatMap(({ title, number, merged }) =>
    title ? [] : merged.map((x) => ({ row: number, ...x })),
  );
  return all.length ? all : undefined;
}
function dataOf(table: Table, ask: Question, query?: string) {
  const { head, rows, more } = pickRows(table, ask, query);
  return {
    columns: head?.texts,
    rows: rows.map((x) => (x.title ? { title: x.texts[0] } : x.texts)),
    merged: mergedOf(head ? [head, ...rows] : rows),
    moreRows: more || undefined,
  };
}
/** What to read of a board, in the order in which people read it. */
function choose(pieces: Piece[], ask: Question) {
  const query = ask.query?.trim().toLowerCase() || undefined;
  const frames = framesOf(pieces);
  const byId = new Map(pieces.map((x) => [x.id, x]));
  const inside = (id: number) => {
    // Frames inside a frame belong to it as well.
    for (let at = frames.get(id); at; at = frames.get(at.id))
      if (at.id === ask.frame) return true;
    return ask.frame === undefined || id === ask.frame;
  };
  const shown = pieces.filter(
    (x) =>
      (!ask.types || ask.types.includes(x.type)) &&
      (x.type === "link"
        ? [x.from, x.to].some(
            ({ piece }) => ask.frame === undefined || (piece && inside(piece)),
          )
        : inside(x.id)) &&
      (matches(x, query) ||
        (x.type === "link" &&
          [x.from, x.to].some(({ piece }) => {
            const end = byId.get(piece ?? 0);
            return end && end.type !== "mind" && matches(end, query);
          }))),
  );
  const boxed = shown.filter((x): x is Boxed => x.type !== "link");
  const links = shown.filter((x): x is Of<"link"> => x.type === "link");
  return { query, frames, byId, boxed: inOrder(boxed), links };
}
/** Both ends in the direction of the arrow. */
function endsOf({ from, to, heads: [start, end] }: Of<"link">) {
  const back = start && !end;
  return {
    from: (back ? to : from).piece,
    to: (back ? from : to).piece,
    sign: start && end ? "↔" : start || end ? "→" : "—",
  };
}
/** Who chose which emoji, by object. */
function reactionsOf(reactions: Reaction[] = []) {
  const found = new Map<number, Map<string, string[]>>();
  for (const { object, emoji, by } of reactions) {
    const all = found.get(object) ?? new Map<string, string[]>();
    found.set(object, all.set(emoji, [...(all.get(emoji) ?? []), by.name]));
  }
  return found;
}
function wordsOf(piece: Boxed, reactions?: Map<string, string[]>) {
  const text = textOf(piece);
  const words = [
    `${piece.id}.`,
    kindOf(piece),
    ...(piece.type === "table" ? [] : [text ? quoted(text) : "(no text)"]),
  ];
  const labels = (piece.labels ?? []).map((x) => `[${line(x.text)}]`);
  if (piece.type === "card") {
    const { status, tags, from, to, assignee, owner, record } = piece;
    words.push(
      ...[
        status && `(${status})`,
        ...labels,
        ...(tags ?? []).map((x) => "#" + x.replace(/\s+/g, "-")),
        (from || to) && `${from ?? ""}..${to ?? ""}`,
        assignee && "@" + assignee,
        owner && "owner " + owner,
        record && `[record ${record}]`,
      ].filter((x): x is string => !!x),
    );
  }
  if (piece.type !== "card") words.push(...labels);
  if (piece.type === "image") words.push(`[asset ${piece.asset}]`);
  if (piece.type === "pdf")
    words.push(`[asset ${piece.asset} page ${piece.page} of ${piece.pages}]`);
  if (piece.href) words.push(`<${piece.href}>`);
  if (piece.group) words.push(`(group ${piece.group})`);
  if (piece.author) words.push(`(by ${line(piece.author)})`);
  for (const [emoji, names] of reactions ?? [])
    words.push(`${emoji} ${names.length} (${names.map(line).join(", ")})`);
  return words.join(" ");
}
function pathTo(tree: Tree, id: number) {
  const names: string[] = [];
  for (let at = tree.get(tree.get(id)?.parent); at; at = tree.get(at.parent))
    names.unshift(line(at.text));
  return names.join(" › ");
}
function mindRows(piece: Of<"mind">, ask: Question, query?: string) {
  if (!query)
    return outlineOf(piece, {
      from: ask.topic,
      depth: ask.depth ?? (ask.map === undefined ? 2 : undefined),
      ids: true,
    }).split("\n");
  const tree = treeOf(piece.topics);
  const below = ask.topic && new Set(branchOf(tree, ask.topic));
  const topics = found(piece, query).filter((x) => !below || below.has(x));
  return topics.map((topic) => {
    const where = pathTo(tree, topic.id);
    const words = [`- ${topic.id}.`, line(topic.text), ...detailsOf(topic)];
    return words.join(" ") + (where && ` (in ${where})`);
  });
}
/** The board as lines of text, with IDs to ask for more. */
export function rowsOf(pieces: Piece[], ask: Question): string[] {
  const { query, frames, byId, boxed, links } = choose(pieces, ask);
  if (ask.map !== undefined) {
    const map = byId.get(ask.map);
    if (map?.type === "table") return tableRows(map, ask, query);
    return map?.type === "mind" ? mindRows(map, ask, query) : [];
  }
  const reactions = reactionsOf(ask.reactions);
  const rows: string[] = [];
  const add = (piece: Boxed) => {
    const pad = (text: string) => rows.push("  " + text);
    rows.push("- " + wordsOf(piece, reactions.get(piece.id)));
    if (piece.type === "card" && piece.body) pad("| " + line(piece.body));
    if (piece.type === "pad")
      for (const note of piece.notes) if (note) pad("- " + quoted(note));
    if (piece.type === "mind") mindRows(piece, ask, query).forEach(pad);
    if (piece.type === "table") tableRows(piece, ask, query).forEach(pad);
  };
  const sections = new Map<number | undefined, Boxed[]>();
  for (const piece of boxed) {
    const key = piece.type === "frame" ? piece.id : frames.get(piece.id)?.id;
    const list = sections.get(key);
    if (!list) sections.set(key, piece.type === "frame" ? [] : [piece]);
    else if (piece.type !== "frame") list.push(piece);
  }
  for (const [id, held] of sections) {
    const frame = byId.get(id ?? 0);
    const parent = frames.get(id ?? 0);
    if (rows.length) rows.push("");
    if (frame)
      rows.push(
        `## Frame ${frame.id}. ${quoted(textOf(frame))}` +
          (parent ? ` in frame ${parent.id}` : ""),
      );
    else if (frames.size) rows.push("## Outside of frames");
    held.forEach(add);
  }
  if (links.length) {
    if (rows.length) rows.push("");
    rows.push("## Connections");
    const name = (id?: number) => {
      const piece = byId.get(id ?? 0);
      if (!piece) return "(nothing)";
      return `${piece.id}. ${line(textOf(piece)) ? quoted(textOf(piece)) : kindOf(piece)}`;
    };
    for (const link of links) {
      const { from, to, sign } = endsOf(link);
      const text = line(link.text);
      rows.push(
        `- ${name(from)} ${sign} ${name(to)}` + (text ? ": " + text : ""),
      );
    }
  }
  return rows;
}
/** The same as data, for programs. */
export function objectsOf(pieces: Piece[], ask: Question): object[] {
  const { query, frames, byId, boxed, links } = choose(pieces, ask);
  if (ask.map !== undefined) {
    const map = byId.get(ask.map);
    if (map?.type === "table")
      return pickRows(map, ask, query).rows.map(
        ({ number, title, texts, merged }) =>
          title
            ? { row: number, title: texts[0] }
            : {
                ...{ row: number, cells: texts },
                ...(merged.length && { merged }),
              },
      );
    if (map?.type !== "mind") return [];
    const tree = treeOf(map.topics);
    const branch =
      ask.topic === undefined ? map.topics : branchOf(tree, ask.topic);
    const wanted = query && new Set(found(map, query));
    // Colors, letters and sizes stay out, like everywhere else.
    return branch
      .filter((x) => !wanted || wanted.has(x))
      .map(
        ({
          shape,
          fill,
          color,
          letterColor,
          size,
          bold,
          italic,
          align,
          vertical,
          width,
          folded,
          structure,
          image,
          ...topic
        }) => ({ ...topic, ...(image && { image: image.asset }) }),
      );
  }
  const reactions = reactionsOf(ask.reactions);
  return [
    ...boxed.map((piece) => ({
      id: piece.id,
      type: piece.type,
      kind: kindOf(piece),
      text: textOf(piece) || undefined,
      frame: frames.get(piece.id)?.id,
      group: piece.group,
      href: piece.href,
      labels: piece.labels?.map((x) => x.text),
      author: piece.author,
      ...(reactions.has(piece.id) && {
        reactions: Object.fromEntries(reactions.get(piece.id)!),
      }),
      ...(piece.type === "card" && {
        body: piece.body,
        status: piece.status,
        tags: piece.tags,
        from: piece.from,
        to: piece.to,
        assignee: piece.assignee,
        owner: piece.owner,
        record: piece.record,
      }),
      ...(piece.type === "pad" && { notes: piece.notes.filter(Boolean) }),
      ...(piece.type === "image" && { asset: piece.asset }),
      ...(piece.type === "pdf" && {
        ...{ asset: piece.asset, page: piece.page, pages: piece.pages },
      }),
      ...(piece.type === "mind" && { topics: piece.topics.length }),
      ...(piece.type === "table" && dataOf(piece, ask, query)),
      ...(ask.places && {
        x: Math.round(piece.x),
        y: Math.round(piece.y),
        width: Math.round(piece.width),
        height: Math.round(piece.height),
      }),
    })),
    ...links.map((link) => {
      const { from, to, sign } = endsOf(link);
      const direction = { "↔": "both", "—": "none", "→": undefined }[sign];
      const text = link.text?.trim() || undefined;
      return { id: link.id, type: link.type, from, to, direction, text };
    }),
  ];
}
/** How many objects of each type there are, to know what to ask for. */
export function countsOf(pieces: Piece[]) {
  const counts: Record<string, number> = {};
  for (const { type } of pieces) counts[type] = (counts[type] ?? 0) + 1;
  return counts;
}
