import { framesOf, inOrder } from "../../../../packages/shared/order";
import { treeOf } from "../../../../packages/shared/mind";
import { layoutOf } from "./mind/layout";
import { boundsOf, cornersOf, type Box } from "./path";
import { outerOf, type Boxed, type Of, type Piece } from "./pieces";

type Ids = ReadonlySet<number>;
/** One view of a presentation. */
export type Step = {
  /** The object that it is about. Without it, it is the whole. */
  about?: number;
  /** The topic of that map. */
  topic?: number;
  /** How many objects are shown as one. */
  count?: number;
  box: Box;
  /** The closest that the view gets. */
  most: number;
  /** It fills the screen, and nothing around it is seen. */
  slide?: true;
  /** Only these are there. */
  shows?: Ids;
  /** These are clear, and the others fade. */
  clear?: Ids;
  /** The same for the topics of a map. */
  light?: Ids;
};
type Bounds = (pieces: Piece[]) => Box;
/** Single objects, groups, and frames with what is in them. */
type Unit = { pieces: Boxed[]; frame?: number; map?: Of<"mind"> };
const closest = 2.2;
const isBoxed = (piece: Piece): piece is Boxed => piece.type !== "link";
const idsOf = (pieces: Piece[]) => new Set(pieces.map(({ id }) => id));

/** The frames in the order in which they are presented. */
export function slidesOf(pieces: Piece[]) {
  const frames = inOrder(pieces.filter((x) => x.type === "frame"));
  const last = Number.MAX_SAFE_INTEGER;
  // Those with the same place stay in the order of the board.
  return frames.sort((a, b) => (a.slide ?? last) - (b.slide ?? last));
}
/** What is best shown when nobody chose. */
export function usualOf(pieces: Piece[]) {
  if (slidesOf(pieces).some((x) => !x.skip)) return "frames";
  const boxed = pieces.filter(isBoxed);
  return boxed.length === 1 && boxed[0].type === "mind" ? "map" : "objects";
}

/** Knows what lies in which frame, and what belongs together. */
class Units {
  private boxed: Boxed[];
  private links: Of<"link">[];
  private around: ReturnType<typeof framesOf>;
  constructor(pieces: Piece[]) {
    this.boxed = pieces.filter(isBoxed);
    this.links = pieces.filter((x) => x.type === "link");
    this.around = framesOf(this.boxed);
  }
  /** What lies directly in a frame, or in none of these pieces. */
  in(frame?: number): Unit[] {
    const units = new Map<number, Unit>();
    const known = idsOf(this.boxed);
    for (const piece of this.boxed) {
      const around = this.around.get(piece.id)?.id;
      if ((around && known.has(around) ? around : undefined) !== frame)
        continue;
      if (piece.type === "frame") {
        const pieces = [piece, ...this.below(piece.id)];
        units.set(-piece.id, { pieces, frame: piece.id });
        continue;
      }
      // Pieces and groups share their numbers.
      const key = piece.group ?? piece.id;
      const unit = units.get(key);
      if (unit) unit.pieces.push(piece);
      else units.set(key, { pieces: [piece] });
    }
    for (const unit of units.values()) {
      const [piece] = unit.pieces;
      if (unit.pieces.length === 1 && piece.type === "mind") unit.map = piece;
    }
    // A unit is read where its box is.
    const boxes = [...units.values()].map((unit) => ({
      ...boundsOf(unit.pieces.flatMap((x) => cornersOf(outerOf(x)))),
      unit,
    }));
    return inOrder(boxes).map(({ unit }) => unit);
  }
  /** Everything in a frame, also in the frames in it. */
  below(frame: number) {
    return this.boxed.filter(({ id }) => {
      const seen = new Set<number>();
      for (let at = this.around.get(id); at; at = this.around.get(at.id)) {
        if (at.id === frame) return true;
        if (seen.has(at.id)) return false;
        seen.add(at.id);
      }
      return false;
    });
  }
  /** The connectors that hold on to nothing else. */
  within(ids: Ids) {
    return this.links.filter(({ from, to }) =>
      [from, to].every((x) => !x.piece || ids.has(x.piece)),
    );
  }
  /** The connectors between some objects and those that were shown before. */
  between(ids: Ids, before: Ids) {
    return this.links.filter(({ from, to }) => {
      const ends = [from, to].flatMap((x) => x.piece ?? []);
      return (
        ends.some((x) => ids.has(x)) &&
        ends.every((x) => ids.has(x) || before.has(x))
      );
    });
  }
}

/** Everything in a frame, also in the frames in it. */
export const inside = (pieces: Piece[], frame: Of<"frame">) =>
  new Units(pieces).below(frame.id);

type Framed = {
  /** What is in a frame appears one by one. */
  build?: boolean;
  /** This one is shown, even if it is usually left out. */
  from?: number;
};
/** One frame after another. */
export function frameSteps(pieces: Piece[], { build, from }: Framed = {}) {
  const units = new Units(pieces);
  return slidesOf(pieces).flatMap((frame): Step[] => {
    if (frame.skip && frame.id !== from) return [];
    const step: Step = {
      about: frame.id,
      box: outerOf(frame),
      most: 8,
      slide: true,
    };
    const parts = build ? units.in(frame.id) : [];
    if (parts.length < 2) return [step];
    return parts.map((_, i) => {
      const hidden = idsOf(parts.slice(i + 1).flatMap((x) => x.pieces));
      const shown = pieces.filter(
        (x) =>
          !hidden.has(x.id) &&
          (x.type !== "link" ||
            ![x.from, x.to].some((y) => y.piece && hidden.has(y.piece))),
      );
      return { ...step, shows: idsOf(shown) };
    });
  });
}
/** A map, then each topic that has others below, and the map again. */
export function mapSteps(map: Of<"mind">, shows?: Ids): Step[] {
  const { nodes } = layoutOf(map);
  const tree = treeOf(map.topics);
  const { id, scale = 1 } = map;
  const all = { about: id, shows, clear: new Set([id]) };
  const whole: Step = { ...all, box: outerOf(map), most: closest };
  const topics = [...nodes.keys()].filter(
    (x, i) => !i || (!tree.get(x)!.folded && tree.kids(x).length),
  );
  return [
    whole,
    ...topics.map((topic): Step => {
      const light = new Set(
        [
          topic,
          ...[...tree.kids(topic), ...tree.sums(topic)].map((x) => x.id),
        ].filter((x) => nodes.has(x)),
      );
      const box = boundsOf([...light].flatMap((x) => cornersOf(nodes.get(x)!)));
      return {
        ...{ ...all, topic, light, most: closest / scale },
        box: {
          x: map.x + box.x * scale,
          y: map.y + box.y * scale,
          width: box.width * scale,
          height: box.height * scale,
        },
      };
    }),
  ];
}
/** Every object, one after another, between two looks at the whole. */
export function objectSteps(
  pieces: Piece[],
  bounds: Bounds,
  /** Only these take part. */
  chosen?: Piece[],
): Step[] {
  const known = idsOf(chosen ?? pieces);
  const own = pieces.filter(
    (x) =>
      known.has(x.id) ||
      // What connects the chosen ones belongs to them.
      (x.type === "link" &&
        [x.from, x.to].every((y) => y.piece && known.has(y.piece))),
  );
  const boxed = own.filter(isBoxed);
  if (!boxed.length) return [];
  const units = new Units(own);
  const shows = chosen && idsOf(own);
  const whole: Step = { box: bounds(own), most: closest, shows };
  const seen = new Set<number>();
  const steps: Step[] = [];
  const visit = (list: Unit[]) => {
    for (const { pieces, frame, map } of list) {
      const ids = idsOf(pieces);
      const links =
        frame === undefined ? units.between(ids, seen) : units.within(ids);
      const clear = new Set([...ids, ...idsOf(links)]);
      if (map) {
        const [first, ...topics] = mapSteps(map, shows);
        steps.push({ ...first, clear }, ...topics);
      } else
        steps.push({
          ...{ about: pieces[0].id, most: closest, shows, clear },
          ...(frame === undefined &&
            pieces.length > 1 && { count: pieces.length }),
          box: bounds(pieces),
        });
      if (frame !== undefined) visit(units.in(frame));
      for (const id of ids) seen.add(id);
    }
  };
  visit(units.in());
  // One object needs no look at the whole.
  return steps.length > 1 ? [whole, ...steps, whole] : steps;
}
