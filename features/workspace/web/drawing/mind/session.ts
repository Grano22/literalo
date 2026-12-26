import {
  branchOf,
  mostTopics,
  topicSchema,
  treeOf,
  type MindData,
  type Structure,
  type SymbolId,
  type Topic,
} from "../../../../../packages/shared/mind";
import { z } from "zod";
import { isAddress } from "../address";
import type { Editor } from "../editor";
import {
  boundsOf,
  cornersOf,
  grown,
  holds,
  overlap,
  type Box,
  type Point,
} from "../path";
import type { Of } from "../pieces";
import type { Press } from "../tools";
import {
  add,
  beside,
  between,
  chosenRange,
  dissolved,
  enclosed,
  found,
  graft,
  indented,
  levels,
  moved,
  outdented,
  patch,
  related,
  removed,
  shiftedBy,
  summed,
  topmost,
  unfolded,
  type Place,
} from "./change";
import { copied, fromText, toggledSymbol, toText } from "./files";
import {
  layoutOf,
  settled,
  spotOf,
  type Layout,
  type Placed,
  type Spot,
} from "./layout";
import { faceOf, lineHeight, type Align } from "../text";

export type Mind = Of<"mind">;
type Made = { map: Mind; id?: number };
type Part = { type: "area" | "relation"; id: number };
/** What the pointer does after it went down on a map. */
export type Held = {
  drag?: (press: Press) => void;
  click?: () => void;
  up?: () => void;
  stop?: () => void;
  /** The whole piece is moved. */
  move?: true;
};
const topicList = z
  .array(topicSchema(z.string().max(2000).refine(isAddress)))
  .min(1)
  .max(mostTopics);
const middle = ({ x, y, width, height }: Box): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});

/**
 * What is chosen inside of a mind map, and everything that changes it. Like
 * the editor it knows no framework. Every change is one step that can be undone.
 */
export class MindSession {
  /** The chosen topics of the selected map. Without any it is meant as a whole. */
  topics: ReadonlySet<number> = new Set();
  /** The chosen area or relation. */
  part?: Part;
  /** The words that are being written. */
  writing?: ({ type: "topic" } & { id: number }) | Part;
  /** The words began with a letter that was typed on the topic. */
  begun = false;
  /** The topics whose relation waits for its other end. */
  joining?: number[];
  hovered?: Box;
  /** Where dragged topics would go. */
  drop?: { boxes: Box[]; near?: Box; line?: [Point, Point] };
  /** The names of new topics, which the page translates. */
  names = { topic: "Topic", sum: "Summary", loose: "Loose topic" };
  /** Opens what a sign of a topic stands for. */
  signed = (_topic: Topic, _kind: "note" | "link" | "record") => {};
  /** Someone wrote other words for a topic that stands for a record. */
  renamed = (_topic: Topic) => {};
  private last?: number;

  constructor(private editor: Editor) {}

  /** The map that is selected by itself. */
  get piece(): Mind | undefined {
    const { selection, scene } = this.editor;
    if (selection.size !== 1) return;
    const piece = scene.get([...selection][0]);
    return piece?.type === "mind" ? piece : undefined;
  }
  get chosen(): Topic[] {
    const { piece, topics } = this;
    return piece?.topics.filter((x) => topics.has(x.id)) ?? [];
  }
  /** The one topic that new ones are added to. */
  get one(): Topic | undefined {
    const { chosen } = this;
    return chosen.length === 1 ? chosen[0] : undefined;
  }
  /** Something inside of the map is meant, and not the map itself. */
  get within() {
    return this.topics.size > 0 || !!this.part;
  }
  /** Forgets what is gone, such as after another piece was selected. */
  follow() {
    const { piece } = this;
    if (piece?.id !== this.last) {
      this.last = piece?.id;
      this.topics = new Set();
      this.part = this.joining = undefined;
    }
    if (!piece || !this.within) return;
    const { nodes, areas, relations } = layoutOf(piece);
    const left = [...this.topics].filter((id) => nodes.has(id));
    if (left.length < this.topics.size) this.topics = new Set(left);
    const { part } = this;
    const all = part?.type === "area" ? areas : relations;
    if (part && !all.some(({ id }) => id === part.id)) this.part = undefined;
  }
  pick(ids: Iterable<number>, show = false) {
    this.topics = new Set(ids);
    this.part = undefined;
    this.follow();
    if (show) this.show();
    this.editor.refresh();
  }
  /** Moves the view when a chosen topic is outside of it. */
  show() {
    const { piece, editor } = this;
    if (!piece || !this.topics.size) return;
    const { nodes } = layoutOf(piece);
    const box = this.toWorld(
      piece,
      boundsOf([...this.topics].flatMap((id) => cornersOf(nodes.get(id)!))),
    );
    const { view } = editor;
    const seen = grown(view.free, -24 / view.scale);
    if (!holds(seen, box)) view.show(middle(box));
  }
  private toMap = ({ x, y, scale = 1 }: Mind, at: Point): Point => ({
    x: (at.x - x) / scale,
    y: (at.y - y) / scale,
  });
  toWorld = ({ x, y, scale = 1 }: Mind, box: Box): Box => ({
    x: x + box.x * scale,
    y: y + box.y * scale,
    width: box.width * scale,
    height: box.height * scale,
  });
  spotAt(piece: Mind, point: Point): Spot | undefined {
    const { scale = 1 } = piece;
    const slack = 4 / this.editor.view.scale / scale;
    return spotOf(layoutOf(piece), this.toMap(piece, point), slack);
  }
  /** Puts something new on the map, and chooses it. */
  change(run: (map: Mind) => Mind | Made, ids?: number[]) {
    const { piece, editor } = this;
    if (!piece || piece.locked) return;
    const made = run(piece);
    const { map, id } = "map" in made ? made : { map: made, id: undefined };
    if (map === piece) return;
    // What was under the pointer may be somewhere else now.
    this.hovered = undefined;
    editor.scene.commit([settled(map, piece)]);
    const next = id !== undefined ? [id] : (ids ?? [...this.topics]);
    if (id !== undefined || ids) this.part = undefined;
    this.topics = new Set(next);
    this.follow();
    if (id !== undefined) this.show();
    editor.refresh();
    return id;
  }

  // Topics
  child() {
    const { one, piece } = this;
    const parent =
      one?.id ?? (this.topics.size ? undefined : piece?.topics[0].id);
    if (parent === undefined) return;
    const text = this.names.topic;
    return this.change((map) =>
      add(patch(map, [parent], { folded: undefined }), { parent }, { text }),
    );
  }
  sibling(before = false) {
    const { one, piece } = this;
    if (!one) return;
    if (one === piece?.topics[0]) return this.child();
    if (one.parent === undefined) return this.child();
    return this.change((map) =>
      beside(map, one.id, { text: this.names.topic }, before),
    );
  }
  above() {
    const { one } = this;
    if (one)
      return this.change((map) =>
        between(map, one.id, { text: this.names.topic }),
      );
  }
  /** A topic without a parent, below everything or at a point. */
  loose(point?: Point) {
    const { piece } = this;
    if (!piece) return;
    const { center, height } = layoutOf(piece);
    const { scale = 1 } = piece;
    const at = point
      ? this.toMap(piece, point)
      : { x: center.x / scale - 60, y: height / scale + 10 };
    return this.change((map) =>
      add(
        map,
        { at: { x: at.x - center.x / scale, y: at.y - center.y / scale } },
        { text: this.names.loose },
      ),
    );
  }
  remove() {
    const { piece, part } = this;
    if (!piece) return;
    if (part)
      return void this.change(
        (map) =>
          part.type === "area"
            ? { ...map, areas: map.areas?.filter((x) => x.id !== part.id) }
            : {
                ...map,
                relations: map.relations?.filter((x) => x.id !== part.id),
              },
        [],
      );
    const tree = treeOf(piece.topics);
    const [first] = topmost(piece, this.topics);
    if (!first) return;
    // The neighbour is chosen next, so the keys work on.
    const all = first.sums ? [] : tree.kids(first.parent ?? 0);
    const left = all.filter((x) => !this.topics.has(x.id));
    const near = left[Math.min(all.indexOf(first), left.length - 1)];
    const next = near?.id ?? first.parent ?? piece.topics[0].id;
    this.change((map) => removed(map, [...this.topics]), [next]);
  }
  /** Removes only the topic, and keeps what is below. */
  dissolve() {
    const { one } = this;
    if (one?.parent !== undefined)
      this.change((map) => dissolved(map, one.id), [one.parent]);
  }
  shift(by: 1 | -1) {
    const { one } = this;
    if (one) this.change((map) => shiftedBy(map, one.id, by));
  }
  indent(deeper: boolean) {
    const { one } = this;
    if (one) this.change((map) => (deeper ? indented : outdented)(map, one.id));
  }
  /** Gives the chosen topics new values. Undefined ones are removed. */
  set(values: Partial<Topic>) {
    this.change((map) => patch(map, this.topics, values));
  }
  symbol(id: SymbolId) {
    const on = !this.chosen.every((x) => x.symbols?.includes(id));
    this.change((map) =>
      this.chosen.reduce(
        (map, { id: topic, symbols = [] }) =>
          symbols.includes(id) === on
            ? map
            : patch(map, [topic], { symbols: toggledSymbol(symbols, id) }),
        map,
      ),
    );
  }
  fold(id?: number) {
    const { piece } = this;
    if (!piece) return;
    const tree = treeOf(piece.topics);
    const ids = (id === undefined ? [...this.topics] : [id]).filter(
      (x) => x !== piece.topics[0].id && tree.kids(x).length,
    );
    const on = !ids.every((x) => tree.get(x)?.folded);
    this.change((map) => patch(map, ids, { folded: on || undefined }));
  }
  /** Folds everything from a level on. */
  level(depth: number) {
    this.change((map) => levels(map, depth));
  }
  arrange(structure: Structure) {
    const { piece, topics } = this;
    const whole = !topics.size || topics.has(piece?.topics[0].id ?? 0);
    this.change((map) =>
      whole ? { ...map, structure } : patch(map, topics, { structure }),
    );
  }
  /** Divides the main topics over both sides again. */
  balance() {
    this.change((map) => {
      const ids = map.topics.filter((x) => x.side).map((x) => x.id);
      return ids.length ? patch(map, ids, { side: undefined }) : map;
    });
  }
  /** Gives the map itself new values. */
  style(values: Partial<Omit<MindData, "topics">>) {
    this.change((map) => {
      const next: Record<string, unknown> = { ...map, ...values };
      for (const [key, value] of Object.entries(values))
        if (value === undefined) delete next[key];
      return next as Mind;
    });
  }
  /** Shows only one branch, or the whole map again. */
  focus(id?: number) {
    this.style({ focus: id });
    if (id !== undefined) this.pick([id], true);
  }
  enclose() {
    this.change((map) => {
      const next = enclosed(map, this.topics);
      const area = next.areas?.at(-1);
      if (next !== map && area) this.part = { type: "area", id: area.id };
      return next;
    });
    if (this.part) this.topics = new Set();
  }
  summarize() {
    this.change((map) => summed(map, this.topics, this.names.sum));
  }
  /** Whether the chosen topics are neighbours, which areas and sums need. */
  get neighbours() {
    const { piece, topics } = this;
    return !!piece && !!topics.size && !!chosenRange(piece, topics);
  }
  /** Joins two chosen topics, or waits for the other one. */
  relate() {
    const ids = [...this.topics];
    if (ids.length === 2) return this.join([ids[0]], ids[1]);
    this.joining = this.joining ? undefined : ids;
    this.editor.refresh();
  }
  private join(from: number[], to: number) {
    this.joining = undefined;
    this.change(
      (map) => from.reduce((map, id) => related(map, id, to).map, map),
      [],
    );
    const made = this.piece?.relations?.at(-1);
    if (made?.to === to) this.part = { type: "relation", id: made.id };
    this.editor.refresh();
  }
  /** Gives the chosen area or relation new values. */
  setPart(values: { text?: string; color?: string; dash?: string }) {
    const { part } = this;
    if (!part) return;
    const change = <T extends { id: number }>(all?: T[]) =>
      all?.map((x) => {
        if (x.id !== part.id) return x;
        const next: Record<string, unknown> = { ...x, ...values };
        for (const key of Object.keys(values)) if (!next[key]) delete next[key];
        return next as T;
      });
    this.change((map) =>
      part.type === "area"
        ? { ...map, areas: change(map.areas) }
        : { ...map, relations: change(map.relations) },
    );
  }
  get partData() {
    const { part, piece } = this;
    const all = part?.type === "area" ? piece?.areas : piece?.relations;
    return part && all?.find((x) => x.id === part.id);
  }
  /** Topics with all of these words. */
  find(query: string) {
    const { piece } = this;
    return piece && query.trim() ? found(piece, query) : [];
  }
  /** Chooses a topic wherever it is, and opens what hides it. */
  reach(id: number) {
    const { piece } = this;
    if (!piece) return;
    const { joining } = this;
    if (joining && !joining.includes(id)) return this.join(joining, id);
    if (!layoutOf(piece).nodes.has(id))
      this.change((map) => unfolded({ ...map, focus: undefined }, id));
    this.pick([id], true);
  }

  // Clipboard
  copy() {
    const { piece } = this;
    const ids = piece ? topmost(piece, this.topics).map((x) => x.id) : [];
    return piece && ids.length
      ? { topics: copied(piece, ids), text: toText(piece.topics, ids) }
      : undefined;
  }
  /** Hangs copied topics or the lines of a text below the chosen one. */
  paste(topics: unknown, text: string) {
    const parent = this.one?.id;
    if (parent === undefined) return false;
    const { data } = topicList.safeParse(topics);
    let list: Topic[] | undefined = data;
    if (!list) {
      const brought = fromText(text, "")?.mind.topics;
      // Without words at the top, only the lines below it are meant.
      const [top] = brought ?? [];
      list = top?.text
        ? brought
        : brought
            ?.slice(1)
            .map((x) =>
              x.parent === top?.id ? { ...x, parent: undefined } : x,
            );
    }
    if (!list?.length) return false;
    const given = list;
    let ids: number[] = [];
    this.change((map) => {
      const made = graft(map, given, { parent });
      ids = made.ids;
      return made.map;
    });
    if (ids.length) this.pick(ids, true);
    return ids.length > 0;
  }
  duplicate() {
    const { piece } = this;
    if (!piece) return;
    const tree = treeOf(piece.topics);
    const heads = topmost(piece, this.topics).filter(
      (x) => x.parent !== undefined && !x.sums,
    );
    let ids: number[] = [];
    this.change((map) =>
      heads.reduce((map, head) => {
        const index = tree.kids(head.parent!).indexOf(head) + 1 + ids.length;
        const place = { parent: head.parent!, index };
        const made = graft(map, branchOf(tree, head.id), place);
        ids = [...ids, ...made.ids];
        return made.map;
      }, map),
    );
    this.pick(ids, true);
  }

  // Pointer
  hover(piece: Mind | undefined, point: Point) {
    const spot = piece && this.spotAt(piece, point);
    const { nodes, areas } = piece ? layoutOf(piece) : {};
    const box =
      spot?.type === "topic"
        ? nodes?.get(spot.id)
        : spot?.type === "area"
          ? areas?.find((x) => x.id === spot.id)?.box
          : undefined;
    this.hovered = piece && box && this.toWorld(piece, box);
    return spot && (spot.type === "area" ? "default" : "pointer");
  }
  /** Nothing is returned when the map is meant as a piece like others. */
  down(piece: Mind, press: Press): Held | undefined {
    const { editor } = this;
    const { selection } = editor;
    const own = selection.size === 1 && selection.has(piece.id);
    if ((selection.has(piece.id) || press.shift) && !own) return;
    const spot = this.spotAt(piece, press.point);
    if (!own) editor.select([piece.id]);
    if (!spot)
      return {
        click: () => this.pick([]),
        drag: ({ point }) => {
          const box = boundsOf([press.point, point]);
          editor.marquee = box;
          const { nodes } = layoutOf(piece);
          this.pick(
            [...nodes]
              .filter(([, node]) => overlap(this.toWorld(piece, node), box))
              .map(([id]) => id),
          );
        },
      };
    if (spot.type === "area" || spot.type === "relation") {
      this.topics = new Set();
      this.part = { type: spot.type, id: spot.id };
      editor.refresh();
      return spot.type === "relation" ? this.bend(piece, spot.id, press) : {};
    }
    const topic = piece.topics.find((x) => x.id === spot.id)!;
    if (spot.type === "sign") {
      const { kind } = spot;
      if (kind === "fold") return { click: () => this.fold(topic.id) };
      this.pick([topic.id]);
      return { click: () => this.signed(topic, kind) };
    }
    const { joining } = this;
    if (joining && !joining.includes(topic.id))
      return { click: () => this.join(joining, topic.id) };
    if (press.shift) {
      const next = new Set(this.topics);
      if (!next.delete(topic.id)) next.add(topic.id);
      this.pick(next);
      return {};
    }
    const many = this.topics.has(topic.id) && this.topics.size > 1;
    if (!many) this.pick([topic.id]);
    // The center moves the whole map.
    if (topic.id === layoutOf(piece).nodes.keys().next().value) return;
    return {
      ...this.carry(piece, press),
      click: many ? () => this.pick([topic.id]) : undefined,
    };
  }
  /** Pulls the middle of a relation away. */
  private bend(piece: Mind, id: number, press: Press): Held {
    const { scale = 1 } = piece;
    const { relations, nodes } = layoutOf(piece);
    const relation = piece.relations!.find((x) => x.id === id)!;
    const [a, b] = [relation.from, relation.to].map((x) =>
      middle(nodes.get(x)!),
    );
    const { middle: mid } = relations.find((x) => x.id === id)!;
    const from = {
      x: mid.x - (a.x + b.x) / 2,
      y: mid.y - (a.y + b.y) / 2,
    };
    return {
      drag: ({ point }) => {
        const bend = {
          x: from.x + (point.x - press.point.x) / scale,
          y: from.y + (point.y - press.point.y) / scale,
        };
        const all = piece.relations!.map((x) =>
          x.id === id ? { ...x, bend } : x,
        );
        this.editor.scene.live([settled({ ...piece, relations: all }, piece)]);
      },
    };
  }
  /** Takes topics to another parent, another place among others or outside. */
  private carry(piece: Mind, press: Press): Held {
    const { editor } = this;
    const layout = layoutOf(piece);
    const { nodes, center } = layout;
    const { scale = 1 } = piece;
    const tree = treeOf(piece.topics);
    const ids = [...this.topics];
    const heads = topmost(piece, ids);
    const taken = new Set(
      heads.flatMap((x) => branchOf(tree, x.id).map((y) => y.id)),
    );
    let place: Place | undefined;
    let side: Topic["side"];
    let copies = false;
    const stop = () => {
      this.drop = undefined;
      editor.refresh();
    };
    return {
      stop,
      drag: ({ point, alt }) => {
        const by = { x: point.x - press.point.x, y: point.y - press.point.y };
        const boxes = heads.flatMap(({ id }) => {
          const node = nodes.get(id);
          const box = node && this.toWorld(piece, node);
          return box ? [{ ...box, x: box.x + by.x, y: box.y + by.y }] : [];
        });
        copies = alt;
        const at = this.toMap(piece, point);
        const found = this.placeFor(piece, layout, at, taken);
        ({ place, side } = found);
        if (!place) {
          const first = nodes.get(heads[0].id)!;
          place = {
            at: {
              x: first.x + by.x / scale - center.x / scale,
              y: first.y + by.y / scale - center.y / scale,
            },
          };
        }
        const line = found.line?.map((x) => {
          const box = this.toWorld(piece, { ...x, width: 0, height: 0 });
          return { x: box.x, y: box.y };
        }) as [Point, Point] | undefined;
        this.drop = {
          boxes,
          line,
          near: found.near && this.toWorld(piece, found.near),
        };
      },
      up: () => {
        stop();
        const to = place;
        if (!to) return;
        if (copies) {
          const parts = heads.flatMap((x) => branchOf(tree, x.id));
          let made: number[] = [];
          this.change((map) => {
            const next = graft(map, parts, to);
            made = next.ids;
            return next.map;
          });
          return this.pick(made);
        }
        this.change((map) => {
          const next = moved(map, ids, to);
          const own = heads.map((x) => x.id);
          return next !== map && side ? patch(next, own, { side }) : next;
        });
      },
    };
  }
  /** The parent that a point means, and the place among its children. */
  private placeFor(
    piece: Mind,
    { nodes }: Layout,
    at: Point,
    taken: ReadonlySet<number>,
  ): {
    place?: Place;
    side?: Topic["side"];
    near?: Box;
    line?: [Point, Point];
  } {
    let best: Placed | undefined;
    let least = 70;
    for (const node of nodes.values()) {
      if (taken.has(node.topic.id)) continue;
      const dx = Math.max(node.x - at.x, 0, at.x - node.x - node.width);
      const dy = Math.max(node.y - at.y, 0, at.y - node.y - node.height);
      const far = Math.hypot(dx, dy);
      if (far < least) [best, least] = [node, far];
    }
    if (!best) return {};
    const tree = treeOf(piece.topics);
    const { topic } = best;
    const parent = nodes.get(topic.parent ?? 0);
    const siblings = topic.sums ? [] : tree.kids(topic.parent ?? 0);
    // Siblings stand below each other, or side by side. Those on the other
    // side of the center say nothing about it.
    const { way } = best;
    const boxes = siblings
      .flatMap((x) => nodes.get(x.id) ?? [])
      .filter((x) => x.way === way);
    const [a, b] = [boxes[0], boxes.at(-1)!].map((x) => x && middle(x));
    const down =
      boxes.length > 1
        ? Math.abs(b.y - a.y) >= Math.abs(b.x - a.x)
        : parent?.way === "left" || parent?.way === "right";
    const share = down
      ? (at.y - best.y) / best.height
      : (at.x - best.x) / best.width;
    if (parent && siblings.length && (share < 0.22 || share > 0.78)) {
      const after = share > 0.5;
      const edge = 5;
      const line: [Point, Point] = down
        ? [
            {
              x: best.x,
              y: after ? best.y + best.height + edge : best.y - edge,
            },
            {
              x: best.x + best.width,
              y: after ? best.y + best.height + edge : best.y - edge,
            },
          ]
        : [
            {
              x: after ? best.x + best.width + edge : best.x - edge,
              y: best.y,
            },
            {
              x: after ? best.x + best.width + edge : best.x - edge,
              y: best.y + best.height,
            },
          ];
      const index = siblings.indexOf(topic) + (after ? 1 : 0);
      return {
        place: { parent: topic.parent!, index },
        side: topic.side,
        near: parent,
        line,
      };
    }
    const both = topic === piece.topics[0] && piece.structure === "balanced";
    return {
      place: { parent: topic.id },
      near: best,
      side: both ? (at.x < middle(best).x ? "left" : "right") : undefined,
    };
  }

  // Words
  /** Writes what a point means. Between the topics a loose one is added. */
  open(piece: Mind, point?: Point) {
    const { editor } = this;
    editor.select([piece.id]);
    const spot = point && this.spotAt(piece, point);
    if (spot?.type === "area" || spot?.type === "relation") {
      this.part = { type: spot.type, id: spot.id };
      return this.write(this.part);
    }
    if (spot) this.pick([spot.id]);
    else if (point && !this.loose(point)) return;
    const { one } = this;
    this.write({ type: "topic", id: one?.id ?? piece.topics[0].id });
  }
  /** Opens a field for the words. A letter that was typed replaces them. */
  write(what = this.meant(), letter?: string) {
    const { piece, editor } = this;
    if (!piece || piece.locked || !what) return;
    if (what.type === "topic") this.pick([what.id], true);
    this.writing = what;
    this.begun = letter !== undefined;
    editor.writing = editor.renderer.editing = piece.id;
    if (letter !== undefined) this.type(letter);
    editor.scene.repaint(piece.id);
    editor.refresh();
  }
  private meant(): MindSession["writing"] {
    const { one, part } = this;
    return part ?? (one && { type: "topic", id: one.id });
  }
  type(text: string) {
    const { piece, writing, editor } = this;
    if (!piece || !writing) return;
    const { type, id } = writing;
    const change = <T extends { id: number }>(all?: T[]) =>
      all?.map((x) => {
        if (x.id !== id) return x;
        const { text: _, ...rest } = x as T & { text?: string };
        const words = text.slice(0, 500);
        return (words ? { ...rest, text: words } : rest) as unknown as T;
      });
    const next: Mind =
      type === "topic"
        ? patch(piece, [id], { text: text.slice(0, 5000) })
        : type === "area"
          ? { ...piece, areas: change(piece.areas) }
          : { ...piece, relations: change(piece.relations) };
    editor.scene.live([settled(next, piece)]);
  }
  wrote() {
    const { writing, piece } = this;
    this.writing = undefined;
    const topic =
      writing?.type === "topic"
        ? piece?.topics.find((x) => x.id === writing.id)
        : undefined;
    if (topic?.record) this.renamed(topic);
  }
  /** Where the field with the words has to be. */
  field() {
    const { piece, writing } = this;
    if (!piece || !writing) return;
    const { nodes, areas, relations } = layoutOf(piece);
    const { scale = 1 } = piece;
    const place = (box: Box) => this.toWorld(piece, box);
    if (writing.type === "topic") {
      const node = nodes.get(writing.id);
      if (!node) return;
      const { x, y, dx, dy, content, style, topic } = node;
      const { words } = content;
      const high = content.words.height;
      const box = { x: x + dx + words.x, y: y + dy + words.y };
      return {
        ...place({ ...box, width: words.width, height: high }),
        part: "topic" + writing.id,
        text: topic.text,
        align: words.align,
        color: style.color,
        size: style.size * scale,
        face: style,
        paper: false,
      };
    }
    const area = areas.find((x) => x.id === writing.id)?.box;
    const at = relations.find((x) => x.id === writing.id)?.middle;
    const all = writing.type === "area" ? piece.areas : piece.relations;
    const text = all?.find((x) => x.id === writing.id)?.text ?? "";
    const wide = 200;
    const box = area
      ? { x: area.x + 6, y: area.y + 1 }
      : { x: (at?.x ?? 0) - wide / 2, y: (at?.y ?? 0) - 9 };
    return {
      ...place({ ...box, width: wide, height: 18 }),
      part: writing.type + writing.id,
      text,
      align: (area ? "left" : "center") as Align,
      color: "#17302a",
      size: 13 * scale,
      face: {},
      paper: true,
    };
  }

  // Keys
  /** The nearest topic in a direction. Parents and children come first. */
  private go(dx: number, dy: number, more = false) {
    const { piece } = this;
    const last = [...this.topics].at(-1);
    if (!piece) return;
    const { nodes } = layoutOf(piece);
    const from = nodes.get(last ?? 0);
    if (!from) return this.pick([nodes.keys().next().value!], true);
    const tree = treeOf(piece.topics);
    const start = middle(from);
    const close = (list: Placed[], lean: number) => {
      let best: Placed | undefined;
      let least = Infinity;
      for (const node of list) {
        const at = middle(node);
        const [x, y] = [at.x - start.x, at.y - start.y];
        const along = x * dx + y * dy;
        const across = Math.abs(x * dy) + Math.abs(y * dx);
        if (along < 4 || node === from) continue;
        // Something far aside is not what the arrow points to.
        if (lean > 1 && across > along * 4) continue;
        const far = along + across * lean;
        if (far < least) [best, least] = [node, far];
      }
      return best;
    };
    const near = (ids: (number | undefined)[]) =>
      ids.flatMap((id) => nodes.get(id ?? 0) ?? []);
    const { topic } = from;
    const kin = (list: Placed[]) =>
      close(
        list.filter((x) => {
          const at = middle(x);
          const [w, h] = [
            (x.width + from.width) / 2,
            (x.height + from.height) / 2,
          ];
          // Really beside it, and not only a little.
          return dx
            ? (at.x - start.x) * dx > Math.min(w, 30)
            : (at.y - start.y) * dy > Math.min(h, 14);
        }),
        0.4,
      );
    const next =
      kin(near(tree.kids(topic.id).map((x) => x.id))) ??
      kin(near(tree.kids(topic.parent ?? 0).map((x) => x.id))) ??
      kin(near([topic.parent])) ??
      close([...nodes.values()], 2.5);
    if (next)
      this.pick(more ? [...this.topics, next.topic.id] : [next.topic.id], true);
  }
  /** What a key does while something inside the map is chosen. */
  key(event: KeyboardEvent): (() => void) | undefined {
    const { shiftKey: shift, altKey: alt } = event;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (!this.piece || this.piece.locked) return;
    if (this.part) {
      return {
        delete: () => this.remove(),
        backspace: () => this.remove(),
        enter: () => this.write(),
        f2: () => this.write(),
      }[key];
    }
    if (!this.topics.size) {
      if (mod || alt) return;
      const center = () =>
        this.pick([layoutOf(this.piece!).nodes.keys().next().value!], true);
      return { enter: center, tab: undefined }[key];
    }
    const { joining, one } = this;
    if (key === "enter" && joining && one && !joining.includes(one.id))
      return () => this.join(joining, one.id);
    if (mod)
      return {
        enter: () => this.above(),
        d: () => this.duplicate(),
        a: () => this.pick(layoutOf(this.piece!).nodes.keys()),
        "/": () => this.fold(),
        backspace: () => this.dissolve(),
        delete: () => this.dissolve(),
        // Nothing else of the board may change while topics are chosen.
        g: () => {},
      }[key];
    if (alt)
      return {
        arrowup: () => this.shift(-1),
        arrowdown: () => this.shift(1),
        arrowleft: () => this.indent(false),
        arrowright: () => this.indent(true),
      }[key];
    const run = {
      tab: shift ? () => this.indent(false) : () => this.child(),
      insert: () => this.child(),
      enter: () => this.sibling(shift),
      delete: () => this.remove(),
      backspace: () => this.remove(),
      f2: () => this.write(),
      arrowleft: () => this.go(-1, 0, shift),
      arrowright: () => this.go(1, 0, shift),
      arrowup: () => this.go(0, -1, shift),
      arrowdown: () => this.go(0, 1, shift),
      pagedown: () => {},
      pageup: () => {},
    }[key] as (() => void) | undefined;
    if (run) return run;
    // Any letter starts to write, as in a table.
    if (event.key.length === 1 && event.key !== " " && this.one)
      return () => this.write(undefined, event.key);
    return;
  }

  /** The boxes of what is chosen, on the board. */
  outlines(): Box[] {
    const { piece, part } = this;
    if (!piece || !this.within) return [];
    const { nodes, areas, relations } = layoutOf(piece);
    const boxes: Box[] = [...this.topics].flatMap((id) => {
      const node = nodes.get(id);
      return node ? [grown(node, 3)] : [];
    });
    if (part?.type === "area")
      boxes.push(...areas.filter((x) => x.id === part.id).map((x) => x.box));
    if (part?.type === "relation")
      boxes.push(
        ...relations
          .filter((x) => x.id === part.id)
          .map((x) => grown(boundsOf(x.points), 4)),
      );
    return boxes.map((x) => this.toWorld(piece, x));
  }
}
/** The font of a field in pixels of the screen. */
export const fieldFace = (face: Parameters<typeof faceOf>[0], size: number) =>
  faceOf(face, size).replace("px ", `px/${lineHeight} `);
