import { drawn } from "./correct";
import { statuses } from "../../../../packages/shared";
import { cardSize, only, recordKind } from "./cards";
import type { Editor, Letters } from "./editor";
import { figureOf, type Figure } from "./figures";
import { sideOf, ways } from "./links";
import {
  boundsOf,
  centerOf,
  holds,
  rotate,
  thin,
  type Box,
  type Point,
} from "./path";
import { takeOff } from "./pads";
import { lifted } from "./peel";
import {
  fitted,
  isLevel,
  isPicture,
  meets,
  outerOf,
  shifted,
  strip,
  toLocal,
  toWorld,
  type Boxed,
  type End,
  type Of,
  type Piece,
} from "./pieces";
import { settled } from "./mind/layout";
import type { Held } from "./mind/session";
import { sized as enlarged } from "./table/layout";
import type { Handle } from "./renderer";
import { Snap } from "./snap";

export type ToolId =
  | "select"
  | "hand"
  | "pen"
  | "shape"
  | "note"
  | "card"
  | "icon"
  | "text"
  | "link"
  | "frame"
  | "eraser";
/** Where the pointer is on the board, and which keys are held. */
export type Press = {
  point: Point;
  /** All places since the last call. Pens report many. */
  points: Point[];
  shift: boolean;
  alt: boolean;
  /** Nothing snaps while Control or Command is held. */
  free: boolean;
};
/** Each tool answers the pointer in its own way. A new one is added below. */
export interface Tool {
  down(press: Press): void;
  drag?(press: Press): void;
  up?(press: Press): void;
  /** A second finger or Escape ends what was begun. */
  cancel?(): void;
}

export const isBoxed = (piece: Piece): piece is Boxed => piece.type !== "link";
export const round = (value: number, step: number) =>
  Math.round(value / step) * step;

/** Moves pieces, and the ends of links that hold on to nothing. */
export const move = (piece: Piece, x: number, y: number): Piece => {
  if (piece.type !== "link") return shifted(piece, x, y);
  const end = (end: End) =>
    end.piece ? end : { ...end, x: end.x + x, y: end.y + y };
  return { ...piece, from: end(piece.from), to: end(piece.to) };
};
export function turned(piece: Piece, around: Point, angle: number): Piece {
  if (piece.type === "link") {
    const end = (end: End) =>
      end.piece ? end : { ...end, ...rotate(end, around, angle) };
    return { ...piece, from: end(piece.from), to: end(piece.to) };
  }
  const center = centerOf(piece);
  const to = rotate(center, around, angle);
  const next = shifted(piece, to.x - center.x, to.y - center.y);
  const sum = ((((piece.angle ?? 0) + angle) % 360) + 360) % 360;
  const result = { ...next, angle: Math.round(sum * 100) / 100 };
  if (!result.angle) delete (result as Partial<Boxed>).angle;
  return shifted(result, 0, 0);
}
/** Scales pieces around a fixed point. */
export function scaled(piece: Piece, fixed: Point, by: number): Piece {
  const at = ({ x, y }: Point) => ({
    x: fixed.x + (x - fixed.x) * by,
    y: fixed.y + (y - fixed.y) * by,
  });
  if (piece.type === "link") {
    const end = (end: End) => (end.piece ? end : { ...end, ...at(end) });
    return { ...piece, from: end(piece.from), to: end(piece.to) };
  }
  const box = {
    ...at(piece),
    width: Math.max(1, piece.width * by),
    height: Math.max(1, piece.height * by),
  };
  if (piece.type === "mind")
    return settled({ ...piece, ...box, scale: mapScale(piece, by) });
  if (piece.type === "table") return enlarged({ ...piece, ...box }, by);
  if ("size" in piece && piece.size)
    return { ...piece, ...box, size: sized(piece.size * by) };
  return { ...piece, ...box };
}
const mapScale = ({ scale = 1 }: Of<"mind">, by: number) =>
  Math.min(10, Math.max(0.1, scale * by));
const sized = (size: number) => Math.min(2000, Math.max(2, size));

/** Pulls a corner or an edge. The opposite one stays, also when turned. */
function pulled(piece: Boxed, handle: Handle, to: Point, keep: boolean): Boxed {
  const { x: hx, y: hy } = handle;
  const local = toLocal(piece, to);
  let width = hx > 0 ? local.x : hx < 0 ? piece.width - local.x : piece.width;
  let height =
    hy > 0 ? local.y : hy < 0 ? piece.height - local.y : piece.height;
  [width, height] = [Math.max(8, width), Math.max(8, height)];
  const corner = !!hx && !!hy;
  if ((corner && keep) || (corner && piece.type === "text")) {
    const by = Math.max(width / piece.width, height / piece.height);
    [width, height] = [piece.width * by, piece.height * by];
  } else if (piece.type === "note" || isPicture(piece)) {
    const by = hx ? width / piece.width : height / piece.height;
    [width, height] = [piece.width * by, piece.height * by];
  }
  let next: Boxed = { ...piece, width, height };
  if (next.type === "mind") {
    const by = Math.max(width / piece.width, height / piece.height);
    next = settled({ ...next, scale: mapScale(next, by) });
  }
  if (next.type === "table") {
    const by = Math.max(width / piece.width, height / piece.height);
    next = enlarged(next, by);
  }
  if (next.type === "text")
    next = fitted(
      corner
        ? { ...next, size: sized((next.size * width) / piece.width) }
        : { ...next, fixed: true },
    );
  // Keeps the point opposite of the handle where it was.
  const still = (box: Boxed) =>
    toWorld(box, {
      x: (box.width * (1 - hx)) / 2,
      y: (box.height * (1 - hy)) / 2,
    });
  const [was, now] = [still(piece), still(next)];
  return { ...next, x: next.x + was.x - now.x, y: next.y + was.y - now.y };
}

function select(editor: Editor): Tool {
  const { scene, view } = editor;
  type Drag = (press: Press) => void;
  let start: Press;
  let drag: Drag | null = null;
  let began = false;
  let click: (() => void) | null = null;
  /** What was taken inside of a mind map. */
  let held: Held | undefined;

  const reset = () => {
    drag = click = null;
    held = undefined;
    began = false;
    editor.marquee = undefined;
    editor.guides = [];
    editor.busy = false;
    editor.refresh();
  };
  const snapTo = (moving: Piece[]) => {
    const own = new Set(moving);
    const others = scene
      .within(view.box)
      .filter((piece) => !own.has(piece))
      .filter(isBoxed)
      .map(outerOf);
    if (editor.boundary) others.push(editor.boundary);
    return new Snap(others, editor.snapping ? editor.step : 0);
  };
  const moveBy = (pieces: Piece[]): Drag => {
    const box = scene.bounds(pieces);
    const snap = snapTo(pieces);
    return ({ point, shift, free }) => {
      let x = point.x - start.point.x;
      let y = point.y - start.point.y;
      // Shift keeps the direction.
      if (shift) Math.abs(x) > Math.abs(y) ? (y = 0) : (x = 0);
      const to = { ...box, x: box.x + x, y: box.y + y };
      const pull = free
        ? { x: 0, y: 0, guides: [] }
        : snap.move(to, 7 / view.scale);
      editor.guides = pull.guides;
      const [dx, dy] = [
        shift && !x ? 0 : x + pull.x,
        shift && !y ? 0 : y + pull.y,
      ];
      scene.live(pieces.map((piece) => move(piece, dx, dy)));
    };
  };
  const pull = (handle: Handle, pieces: Piece[]): Drag => {
    const [one] = pieces;
    if (handle.kind === "rotate") {
      const center = centerOf(
        pieces.length === 1 && isBoxed(one) ? one : scene.bounds(pieces),
      );
      const angle = ({ x, y }: Point) =>
        (Math.atan2(y - center.y, x - center.x) * 180) / Math.PI;
      const from = angle(start.point);
      const before = pieces.length === 1 && isBoxed(one) ? (one.angle ?? 0) : 0;
      return ({ point, shift, free }) => {
        let by = before + angle(point) - from;
        const near = round(by, 90);
        if (shift) by = round(by, 15);
        else if (!free && Math.abs(by - near) < 3) by = near;
        scene.live(pieces.map((x) => turned(x, center, by - before)));
      };
    }
    if (handle.kind === "from" || handle.kind === "to") {
      const link = one as Of<"link">;
      const { kind } = handle;
      return ({ point }) => {
        const end = editor.endAt(point);
        editor.target = scene.get(end.piece);
        scene.live([{ ...link, [kind]: end }]);
      };
    }
    if (handle.kind === "link") return connectFrom(one as Boxed, handle);
    if (pieces.length === 1 && isBoxed(one)) {
      const snap = snapTo(pieces);
      return ({ point, shift, free }) => {
        let to = point;
        editor.guides = [];
        if (!free && !one.angle) {
          const { guides, x, y } = snap.move(
            { ...point, width: 0, height: 0 },
            7 / view.scale,
            { x: handle.x ? [0] : [], y: handle.y ? [0] : [] },
          );
          to = { x: point.x + x, y: point.y + y };
          editor.guides = guides;
        }
        scene.live([pulled(one, handle, to, shift || isPicture(one))]);
      };
    }
    const box = scene.bounds(pieces);
    const fixed = {
      x: handle.x > 0 ? box.x : box.x + box.width,
      y: handle.y > 0 ? box.y : box.y + box.height,
    };
    const whole = Math.hypot(box.width, box.height) || 1;
    return ({ point }) => {
      const far =
        ((point.x - fixed.x) * handle.x * box.width +
          (point.y - fixed.y) * handle.y * box.height) /
        whole;
      const by = Math.max(0.02, far / whole);
      scene.live(pieces.map((piece) => scaled(piece, fixed, by)));
    };
  };
  /** Lifts the top note of a stack. Further away it comes off. */
  const tearFrom = (pad: Of<"pad">): Drag => {
    const { sheets } = editor.renderer;
    const grip = toLocal(pad, start.point);
    let carry: Drag | undefined;
    return (press) => {
      if (carry) return carry(press);
      const now = toLocal(pad, press.point);
      const by = { x: now.x - grip.x, y: now.y - grip.y };
      const lift = lifted(pad, grip, by);
      if (Math.hypot(by.x, by.y) < pad.height * 0.6)
        return sheets.lift(pad.id, lift);
      sheets.drop();
      const { note, rest } = takeOff(pad, scene.nextId(), scene.above());
      scene.live(rest ? [rest, note] : [note], rest ? [] : [pad.id]);
      sheets.fly(note.id, { x: 0, y: 0 }, lift);
      editor.select([note.id]);
      carry = moveBy([note]);
      carry(press);
    };
  };
  const connectFrom = (from: Boxed, handle: Handle): Drag => {
    const side = ways.findIndex((x) => x.x === handle.x && x.y === handle.y);
    const id = scene.nextId();
    const z = scene.above();
    const at = toWorld(from, sideOf(from, side));
    return ({ point }) => {
      const to = editor.endAt(point, from.id);
      editor.target = scene.get(to.piece);
      scene.live([editor.newLink({ ...at, piece: from.id, side }, to, id, z)]);
      if (!editor.selection.has(id)) editor.select([id]);
    };
  };
  return {
    down(press) {
      start = press;
      const { point, shift, alt } = press;
      const reaction = shift || alt ? undefined : scene.reactionAt(point);
      if (reaction) {
        click = () => editor.react(reaction.id, reaction.emoji);
        return;
      }
      const handle = editor.handleAt(point);
      const chosen = editor.pieces.filter((piece) => !piece.locked);
      if (handle) {
        editor.busy = true;
        drag = pull(handle, editor.along(chosen));
        // Dragging the dot of a side needs a way, a click does nothing.
        return;
      }
      const table = editor.table.piece;
      held = alt ? undefined : editor.table.down(press);
      if (held) {
        drag = held.move ? moveBy([table!]) : (held.drag ?? null);
        click = held.click ?? null;
        return;
      }
      const signed = shift || alt ? undefined : editor.signed(point);
      const piece = signed ?? scene.at(point, 8 / view.scale);
      if (piece?.type === "mind" && !piece.locked) {
        held = editor.mind.down(piece, press);
        if (held) {
          drag = held.drag ?? null;
          click = held.click ?? null;
          return;
        }
      }
      if (!piece) {
        const before = shift ? [...editor.selection] : [];
        if (!shift) editor.select([]);
        drag = ({ point }) => {
          const box = boundsOf([start.point, point]);
          editor.marquee = box;
          const inside = scene
            .within(box)
            .filter((x) => !x.locked)
            .filter((x) =>
              x.type === "frame" || isLevel(x)
                ? holds(box, outerOf(x))
                : meets(x, scene.geometry(x.id), box) ||
                  holds(box, scene.bounds([x])),
            );
          editor.select([...before, ...inside.map(({ id }) => id)]);
        };
        return;
      }
      if (shift) {
        editor.toggle(piece.id);
        if (!editor.selection.has(piece.id)) return;
      } else if (!editor.selection.has(piece.id)) editor.select([piece.id]);
      else if (editor.selection.size > 1)
        click = () => editor.select([piece.id]);
      const moving = editor.pieces.filter((x) => !x.locked);
      if (signed) click = () => editor.follow(signed);
      else if (table && table === piece)
        click = () => editor.table.clicked(point);
      if (!moving.length) return;
      if (piece.type === "pad" && !shift && !alt && onSheet(piece, point)) {
        editor.select([piece.id]);
        drag = tearFrom(piece);
        return;
      }
      drag = (press) => {
        // The copy stays and the original is pulled away, which looks the same.
        if (alt) editor.copies(moving);
        drag = moveBy(editor.along(moving));
        drag(press);
      };
    },
    drag(press) {
      if (!drag) return;
      const { x, y } = start.point;
      const far = Math.hypot(press.point.x - x, press.point.y - y);
      if (!began && far * view.scale < 4) return;
      began = editor.busy = true;
      drag(press);
      editor.refresh();
    },
    up() {
      editor.renderer.sheets.release();
      if (began) {
        held?.up?.();
        scene.settle();
      } else click?.();
      editor.target = undefined;
      const made = began;
      reset();
      if (made) editor.select([...editor.selection]);
    },
    cancel() {
      editor.renderer.sheets.drop();
      held?.stop?.();
      scene.cancel();
      editor.target = undefined;
      reset();
      editor.select([...editor.selection]);
    },
  };
}
function pen(editor: Editor): Tool {
  const { scene, renderer } = editor;
  let points: Point[] = [];
  return {
    down({ point }) {
      points = [point];
      editor.select([]);
      renderer.begin(editor.pen, point);
    },
    drag({ points: next, shift }) {
      if (shift) return;
      for (const point of next) points.push(point);
      renderer.extend(next);
    },
    up({ point, shift }) {
      if (shift) points = [points[0], point];
      points = thin(points, 1.5 / editor.view.scale);
      const { color, stroke, soft } = editor.pen;
      const piece = drawn([points], {
        id: scene.nextId(),
        z: scene.above(),
        color,
        stroke,
        size: 20,
        ...(soft && { soft: true }),
      });
      scene.commit([piece]);
      renderer.end();
      if (!soft) editor.drew(piece.id, points);
    },
    cancel() {
      renderer.end();
    },
  };
}
/** Only what is chosen, because files know no empty values. */
export const lettersOf = (letters: Letters): Letters =>
  Object.fromEntries(Object.entries(letters).filter(([, value]) => value));
/** Below its glued strip a stack gives notes. */
export const onSheet = (pad: Of<"pad">, point: Point) =>
  toLocal(pad, point).y > pad.height * strip;
/** Tools that pull up a box. A click without a way takes the usual size. */
function box(
  editor: Editor,
  usual: () => { width: number; height: number },
  make: (box: Box, id: number) => Piece,
  writes = () => false,
): Tool {
  const { scene, view } = editor;
  let from: Point;
  let id = 0;
  let moved = false;
  const snapped = ({ x, y }: Point, free: boolean) =>
    editor.snapping && !free
      ? { x: round(x, editor.step), y: round(y, editor.step) }
      : { x, y };
  return {
    down({ point, free }) {
      from = snapped(point, free);
      id = scene.nextId();
      moved = false;
      editor.select([]);
    },
    drag({ point, shift, free }) {
      const to = snapped(point, free);
      const far = Math.hypot(to.x - from.x, to.y - from.y) * view.scale;
      if (!moved && far < 6) return;
      moved = true;
      let width = to.x - from.x;
      let height = to.y - from.y;
      if (shift) {
        const side = Math.max(Math.abs(width), Math.abs(height));
        width = Math.sign(width || 1) * side;
        height = Math.sign(height || 1) * side;
      }
      const box = boundsOf([from, { x: from.x + width, y: from.y + height }]);
      const size = {
        width: Math.max(1, box.width),
        height: Math.max(1, box.height),
      };
      scene.live([make({ ...box, ...size }, id)]);
    },
    up() {
      if (!moved) {
        const { width, height } = usual();
        const [x, y] = [from.x - width / 2, from.y - height / 2];
        scene.live([make({ x, y, width, height }, id)]);
      }
      const write = writes();
      if (!write) scene.settle();
      editor.use("select");
      editor.select([id]);
      if (write) editor.write(id);
    },
    cancel() {
      scene.cancel();
    },
  };
}
function link(editor: Editor): Tool {
  const { scene } = editor;
  let from: End;
  let id = 0;
  let z = 0;
  return {
    down({ point }) {
      from = editor.endAt(point);
      id = scene.nextId();
      z = scene.above();
      editor.select([]);
    },
    drag({ point }) {
      const to = editor.endAt(point, from.piece);
      editor.target = scene.get(to.piece);
      if (Math.hypot(point.x - from.x, point.y - from.y) < 4) return;
      scene.live([editor.newLink(from, to, id, z)]);
    },
    up() {
      scene.settle();
      editor.target = undefined;
      if (!scene.get(id)) return editor.refresh();
      editor.use("select");
      editor.select([id]);
    },
    cancel() {
      editor.target = undefined;
      scene.cancel();
    },
  };
}
function eraser({ scene, view, select }: Editor): Tool {
  let last: Point;
  const erase = (point: Point) => {
    const piece = scene.at(point, 8 / view.scale, (x) => !x.locked, true);
    if (piece) scene.live([], [piece.id]);
  };
  return {
    down({ point }) {
      select([]);
      erase((last = point));
    },
    drag({ points }) {
      // A fast pointer jumps, so the way between is searched as well.
      for (const point of points) {
        const [x, y] = [point.x - last.x, point.y - last.y];
        const steps = Math.ceil((Math.hypot(x, y) * view.scale) / 8);
        for (let i = 1; i <= steps; i++)
          erase({ x: last.x + (x * i) / steps, y: last.y + (y * i) / steps });
        last = point;
      }
    },
    up: () => scene.settle(),
    cancel: () => scene.cancel(),
  };
}
export const createTools = (editor: Editor): Record<ToolId, Tool> => {
  const { scene, style } = editor;
  const figure = () => figureOf(editor.style.figure) as Figure;
  return {
    select: select(editor),
    hand: { down() {} },
    pen: pen(editor),
    shape: box(
      editor,
      () => ({ width: 130 * figure().aspect, height: 130 }),
      (box, id) => ({
        ...box,
        type: "shape",
        id,
        z: scene.get(id)?.z ?? scene.above(),
        figure: figure().id,
        color: style.color,
        stroke: style.stroke,
        size: 20,
        ...lettersOf({ ...style.letters.shape, size: undefined }),
        ...(style.dash && { dash: style.dash }),
        ...(style.fill && { fill: style.fill }),
      }),
    ),
    note: box(
      editor,
      () => ({ width: 180, height: 180 }),
      ({ x, y, width, height }, id) => {
        const side = Math.max(40, width, height);
        const note = {
          id,
          z: scene.get(id)?.z ?? scene.above(),
          x,
          y,
          width: side,
          height: side,
          fill: editor.style.note,
          ...lettersOf(editor.style.letters.note),
        };
        return editor.style.stack
          ? { ...note, type: "pad", notes: [], endless: true }
          : { ...note, type: "note" };
      },
      () => !editor.style.stack,
    ),
    card: box(
      editor,
      () => cardSize,
      (box, id) => ({
        ...box,
        width: Math.max(160, box.width),
        height: Math.max(60, box.height),
        type: "card",
        id,
        z: scene.get(id)?.z ?? scene.above(),
        kind: editor.style.card.kind,
        fill: editor.style.card.fill,
        ...only(editor.style.card),
        ...(recordKind(editor.style.card.kind) === "Ticket" && {
          status: statuses[0],
        }),
      }),
      () => true,
    ),
    icon: box(
      editor,
      () => ({ width: 72, height: 72 }),
      ({ x, y, width, height }, id) => {
        const { icon, tile, name } = editor.style.part;
        const side = Math.max(8, width, height);
        return {
          type: "icon",
          id,
          z: scene.get(id)?.z ?? scene.above(),
          x,
          y,
          width: side,
          height: side,
          icon,
          color: editor.style.color,
          ...(tile && { tile }),
          ...(name && { text: name, ...editor.style.caption }),
        };
      },
    ),
    text: {
      down() {},
      up: ({ point }) => editor.newText(point),
    },
    link: link(editor),
    frame: box(
      editor,
      () => editor.frameSize,
      (box, id) => ({
        ...box,
        type: "frame",
        id,
        // Frames lie below what they hold.
        z: scene.get(id)?.z ?? scene.below(),
        text: editor.frameName(id),
      }),
    ),
    eraser: eraser(editor),
  };
};
