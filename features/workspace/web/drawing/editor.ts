import {
  asDrawn,
  asFigure,
  cluster,
  drawn,
  pointsSomewhere,
  strokesOf,
  type Drawn,
} from "./correct";
import { clustersOf, inGrid, type By } from "./arrange";
import type { Caption, Picture } from "./caption";
import { cardSize, only, type Card } from "./cards";
import { figures, type Figure } from "./figures";
import { onFont } from "./fonts";
import { around, boundaryOf, type Format, type Region } from "./formats";
import { sideOf, ways } from "./links";
import {
  boundsOf,
  centerOf,
  cornersOf,
  grown,
  holds,
  overlap,
  rotate,
  type Box,
  type Point,
} from "./path";
import { takeOff } from "./pads";
import {
  board,
  fitted,
  isLevel,
  isPicture,
  outerOf,
  shifted,
  signAt,
  signSize,
  toLocal,
  toWorld,
  type Boxed,
  type End,
  type Of,
  type Piece,
} from "./pieces";
import { limit, recognize, type Found } from "./recognize";
import type { Label } from "../../../../packages/shared/board";
import type { MindData } from "../../../../packages/shared/mind";
import { settled } from "./mind/layout";
import { MindSession } from "./mind/session";
import { Renderer, type Handle, type Overlay } from "./renderer";
import { fontsOf, settled as laid, type Table } from "./table/layout";
import { TableSession } from "./table/session";
import { Scene } from "./scene";
import type { Guide } from "./snap";
import { forgetWidths, type Align, type Vertical } from "./text";
import {
  createTools,
  isBoxed,
  lettersOf,
  move,
  onSheet,
  round,
  scaled,
  turned,
  type Press,
  type Tool,
  type ToolId,
} from "./tools";
import { View } from "./view";

/** A page of a document, and how large it is. */
export type Sized = { page: number; width: number; height: number };
/** Whether a point is on an object, not on its caption. */
function isInside(piece: Boxed, point: Point) {
  const { x, y } = toLocal(piece, point);
  return x >= 0 && y >= 0 && x <= piece.width && y <= piece.height;
}
export type Letters = {
  font?: string;
  bold?: true;
  italic?: true;
  align?: Align;
  vertical?: Vertical;
  letterColor?: string;
  /** Only notes. Other text always has a size. */
  size?: number;
};
export type Style = {
  color: string;
  stroke: number;
  dash?: "dashed" | "dotted";
  fill?: string;
  note: string;
  /** Sticky notes come as a stack to tear them from. */
  stack: boolean;
  /** How the text of new pieces is set, by what holds it. */
  letters: Record<"note" | "text" | "shape", Letters>;
  size: number;
  /** The icon that is added next, and its label. */
  part: { icon: string; tile?: string; name?: string };
  caption: Caption;
  figure: string;
  route: Of<"link">["route"];
  heads: [boolean, boolean];
  soft: boolean;
  /** The kind and the look of the card that is added next. */
  card: Pick<Card, "kind" | "fill" | "color" | "stroke" | "dash">;
};
const letters = ["size", "font", "bold", "italic", "align"] as const;
/** Text that lies in a box can also be at its top or bottom. */
const boxed = [...letters, "vertical"] as const;
const caption = ["ribbon", "above", "bare"] as const;
const hasBorder = ({ type }: Piece) =>
  type === "note" || type === "card" || type === "table";
/** Whether a piece can be without something. */
const optional = (piece: Piece, key: keyof Look) =>
  key === "fill"
    ? piece.type === "shape"
    : key === "stroke"
      ? hasBorder(piece)
      : true;
/** What can be changed on each type of piece. */
const styled = {
  shape: ["color", "stroke", "dash", "fill", "letterColor", ...boxed],
  note: ["color", "stroke", "dash", "fill", "letterColor", ...boxed],
  card: ["color", "stroke", "dash", "fill"],
  pad: ["fill", "letterColor", ...boxed],
  text: ["color", ...letters],
  icon: ["color", "letterColor", ...letters, ...caption],
  image: ["letterColor", ...letters, ...caption],
  pdf: ["letterColor", ...letters, ...caption],
  ui: ["color", "dark"],
  table: ["color", "stroke", "dash", "letterColor", ...boxed],
  frame: [],
  mind: [],
  link: ["color", "stroke", "dash", "route", "heads"],
} as const;
export type Look = Letters &
  Partial<
    Pick<Style, "color" | "stroke" | "dash" | "fill" | "route" | "heads">
  > &
  Caption & { dark?: true };
export type Edge = "left" | "center" | "right" | "top" | "middle" | "bottom";
const everything = new Set(figures.map(({ id }) => id));

/**
 * The editor without a page around it. It joins the pieces, the view, the
 * tools and the selection, and knows no framework.
 */
export class Editor {
  scene = new Scene();
  view = new View();
  renderer: Renderer;
  selection: ReadonlySet<number> = new Set();
  tool: ToolId = "pen";
  format?: Format;
  region: Region = { x: 0, y: 0, scale: 1 };
  /** Pieces snap to the grid. They always snap to each other. */
  snapping = false;
  step = 20;
  correcting = true;
  enabled: ReadonlySet<string> = new Set();
  frameSize = { width: 800, height: 450 };
  style: Style = {
    color: "#17302a",
    stroke: 3,
    note: "#fff1a1",
    stack: false,
    letters: { note: {}, text: {}, shape: {} },
    size: 20,
    part: { icon: "lucide:server", tile: "#c2560c", name: "Server" },
    caption: {},
    figure: "Shapes/Rectangle",
    route: "elbow",
    heads: [false, true],
    soft: false,
    card: { kind: "custom", fill: "#ffffff" },
  };
  /** Set while the pointer works on something. */
  busy = false;
  marquee?: Box;
  guides: Guide[] = [];
  /** The piece a link would hold on to. */
  target?: Piece;
  hovered?: Piece;
  /** The piece whose text is being written. */
  writing: number | null = null;
  /** Runs once per frame after anything changed. */
  changed = () => {};
  /** Tells the page the last correction, or that a drawing stayed. */
  corrected = (_name: string | null) => {};
  titled = (count: number) => "Frame " + count;
  private tools: Record<ToolId, Tool>;
  private pressed = false;
  private pending: { id: number; points: Point[] }[] = [];
  private timer?: ReturnType<typeof setTimeout>;

  constructor(base: HTMLCanvasElement, top: HTMLCanvasElement) {
    this.renderer = new Renderer(base, top, this.scene, this.view);
    this.renderer.overlay = () => this.overlay();
    this.renderer.painted = () => this.changed();
    this.renderer.topic = () =>
      this.mind.writing?.type === "topic" ? this.mind.writing.id : undefined;
    this.renderer.cell = () => this.table.writing;
    this.tools = createTools(this);
    this.unheard = onFont((font) => {
      forgetWidths();
      const has = (piece: Piece) =>
        piece.type === "table"
          ? fontsOf(piece).includes(font)
          : "font" in piece && piece.font === font;
      this.scene.renew(has);
      // Topics got wider or narrower, and their places with them.
      for (const piece of this.scene.all())
        if (!has(piece)) continue;
        else if (piece.type === "mind")
          this.scene.adjust(settled(piece, piece));
        else if (piece.type === "table") this.scene.adjust(laid(piece));
    });
  }
  private unheard: () => void;
  /** What is chosen and done inside of a mind map. */
  mind = new MindSession(this);
  /** The same inside of a table. */
  table = new TableSession(this);
  /** What is chosen inside of the one piece that is selected. */
  get session() {
    return this.mind.piece ? this.mind : this.table.piece && this.table;
  }
  stop() {
    clearTimeout(this.timer);
    this.unheard();
    this.renderer.stop();
  }
  refresh = () => this.renderer.refresh();
  /** The edges of the format on the board. */
  get boundary() {
    const { format, region } = this;
    return format && { ...boundaryOf(format, region), free: format.free };
  }
  get pen() {
    const { color, stroke, soft } = this.style;
    return soft ? { color, stroke: stroke * 5, soft } : { color, stroke };
  }

  // Selection
  get pieces(): Piece[] {
    return [...this.selection].flatMap((id) => this.scene.get(id) ?? []);
  }
  /** Selects pieces together with their groups. */
  select = (ids: Iterable<number>) => {
    const found = new Set<number>();
    const groups = new Set<number>();
    for (const id of ids) {
      const piece = this.scene.get(id);
      if (piece?.group) groups.add(piece.group);
      if (piece) found.add(id);
    }
    if (groups.size)
      for (const { id, group } of this.scene.all())
        if (group && groups.has(group)) found.add(id);
    this.selection = found;
    this.mind.follow();
    this.table.follow();
    this.refresh();
  };
  toggle(id: number) {
    const group = this.scene.get(id)?.group;
    const ids = [...this.selection];
    this.select(
      this.selection.has(id)
        ? ids.filter(
            (x) => x !== id && (!group || this.scene.get(x)?.group !== group),
          )
        : [...ids, id],
    );
  }
  selectAll() {
    this.use("select");
    this.select(
      this.scene
        .all()
        .filter((x) => !x.locked)
        .map(({ id }) => id),
    );
  }
  /** Steps through the pieces, for people who cannot point. */
  next(way: 1 | -1, add = false) {
    const all = this.scene.all();
    if (!all.length) return;
    const last = this.scene.get([...this.selection].at(-1));
    const place = last ? all.indexOf(last) + way : way > 0 ? 0 : -1;
    const piece = all.at(place % all.length)!;
    this.select(add ? [...this.selection, piece.id] : [piece.id]);
    const box = this.scene.bounds([piece]);
    if (!holds(this.view.box, box)) this.view.center(centerOf(box));
  }
  /** The corners around the selection. One turned piece has a turned frame. */
  frame(): { box: Box; angle: number; corners: Point[] } | undefined {
    const { pieces } = this;
    if (!pieces.length) return;
    const [one] = pieces;
    if (pieces.length === 1 && isBoxed(one)) {
      const center = centerOf(one);
      const angle = one.angle ?? 0;
      const corners = cornersOf(one).map((x) => rotate(x, center, angle));
      return { box: one, angle, corners };
    }
    const box = this.scene.bounds(pieces);
    return { box, angle: 0, corners: cornersOf(box) };
  }
  handles(): Handle[] {
    const { pieces, view } = this;
    if (this.tool !== "select" || !pieces.length || this.writing) return [];
    if (pieces.some((piece) => piece.locked) || this.session?.within) return [];
    const [one] = pieces;
    if (pieces.length === 1 && one.type === "link") {
      const [from, to] = this.scene.geometry(one.id).ends!;
      const end = { x: 0, y: 0, cursor: "grab" };
      return [
        { ...end, kind: "from", point: from },
        { ...end, kind: "to", point: to },
      ];
    }
    const { box, angle } = this.frame()!;
    const center = centerOf(box);
    const at = (hx: number, hy: number, out = 0): Point =>
      rotate(
        {
          x: center.x + hx * (box.width / 2 + out / view.scale),
          y: center.y + hy * (box.height / 2 + out / view.scale),
        },
        center,
        angle,
      );
    const cursors = ["ew", "nwse", "ns", "nesw"];
    const handles: Handle[] = [];
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1]) {
        if (!x && !y) continue;
        const side = !x || !y;
        if (side && pieces.length > 1) continue;
        if (side && one.type === "text" && !x) continue;
        if (side && (isPicture(one) || isLevel(one))) continue;
        const way = Math.round((Math.atan2(y, x) * 180) / Math.PI + angle);
        const cursor = cursors[((Math.round(way / 45) % 4) + 4) % 4];
        handles.push({
          kind: "resize",
          point: at(x, y),
          x,
          y,
          cursor: cursor + "-resize",
        });
      }
    if (!this.busy) {
      const corner = { kind: "rotate", x: -1, y: 1, cursor: "grab" } as const;
      if (!pieces.some(isLevel))
        handles.push({ ...corner, point: at(-1, 1, 20) });
      if (pieces.length === 1 && one.type !== "frame")
        for (const { x, y } of ways)
          handles.push({
            kind: "link",
            // The bars of a table lie between.
            point: at(x, y, one.type === "table" ? 40 : 22),
            x,
            y,
            cursor: "crosshair",
          });
    }
    return handles;
  }
  handleAt(point: Point): Handle | undefined {
    const { x, y } = this.view.toScreen(point);
    const box = this.frame()?.box;
    const handles = this.handles();
    // On small pieces the corners would cover everything else.
    const small =
      !!box && Math.min(box.width, box.height) * this.view.scale < 26;
    const found = handles
      .map((handle) => {
        const at = this.view.toScreen(handle.point);
        return { handle, far: Math.hypot(at.x - x, at.y - y) };
      })
      .filter(
        ({ far, handle }) =>
          far < 11 && !(small && handle.kind === "resize" && far > 7),
      )
      .sort((a, b) => a.far - b.far);
    return found[0]?.handle;
  }
  private overlay(): Overlay {
    const { pieces, selection } = this;
    if (this.renderer.show) return { outlines: [], handles: [], guides: [] };
    const { mind } = this;
    const table = this.table.overlay();
    const frame = this.writing || mind.within ? undefined : this.frame();
    const link = pieces.length === 1 && pieces[0].type === "link";
    const hover = this.target ?? (this.busy ? undefined : this.hovered);
    return {
      boundary: this.boundary,
      marquee: this.marquee,
      guides: this.guides,
      handles: this.busy && !link ? [] : this.handles(),
      hover:
        hover && !selection.has(hover.id) && !mind.hovered ? hover : undefined,
      chosen: this.writing ? [] : [...mind.outlines(), ...table.chosen],
      grips: this.busy ? undefined : table.grips,
      near: this.busy ? undefined : mind.hovered,
      drop: mind.drop ?? (table.line && { boxes: [], line: table.line }),
      frame: link ? undefined : frame?.corners,
      outlines:
        pieces.length > 1 && pieces.length < 300
          ? pieces
              .filter(isBoxed)
              .map((x) =>
                cornersOf(x).map((c) => rotate(c, centerOf(x), x.angle)),
              )
          : [],
    };
  }

  // Pointer
  use(tool: ToolId) {
    this.correct();
    this.tool = tool;
    this.hovered = undefined;
    this.select(tool === "select" ? this.selection : []);
  }
  down(press: Press) {
    clearTimeout(this.timer);
    this.pressed = true;
    this.hovered = undefined;
    this.tools[this.tool].down(press);
  }
  drag(press: Press) {
    if (this.pressed) this.tools[this.tool].drag?.(press);
    else this.hover(press.point);
  }
  up(press: Press) {
    if (!this.pressed) return;
    this.pressed = false;
    this.tools[this.tool].up?.(press);
  }
  /** Returns whether there was something to end. */
  cancel() {
    const { pressed } = this;
    this.pressed = false;
    if (pressed) this.tools[this.tool].cancel?.();
    return pressed;
  }
  cursor = "default";
  private hover(point: Point) {
    const { tool, scene, view } = this;
    if (tool !== "select" && tool !== "link") {
      this.cursor =
        { hand: "grab", text: "text" }[tool as string] ?? "crosshair";
      return;
    }
    const reaction = tool === "select" && scene.reactionAt(point);
    const handle = reaction ? undefined : this.handleAt(point);
    const grip =
      tool === "select" && !handle && !reaction
        ? this.table.hover(point)
        : this.table.leave();
    const piece = handle || grip ? undefined : scene.at(point, 8 / view.scale);
    this.cursor =
      grip ??
      (piece && piece === this.table.piece && this.table.within
        ? "cell"
        : undefined) ??
      (tool === "link"
        ? "crosshair"
        : (handle?.cursor ??
          (reaction || this.signed(point) ? "pointer" : undefined) ??
          (piece?.type === "pad" && !piece.locked && onSheet(piece, point)
            ? "grab"
            : piece
              ? "move"
              : "default")));
    const { hovered } = this.mind;
    const map = tool === "select" && piece?.type === "mind" ? piece : undefined;
    const cursor = this.mind.hover(map?.locked ? undefined : map, point);
    if (map) this.cursor = cursor ?? "default";
    if (piece !== this.hovered || hovered !== this.mind.hovered) {
      this.hovered = piece;
      this.refresh();
    }
  }
  /** Where the end of a link would hold on. */
  endAt(point: Point, not?: number): End {
    const { scene, view } = this;
    const { x, y } = point;
    const near = 16 / view.scale;
    const piece = scene.at(
      point,
      near,
      (piece) => isBoxed(piece) && piece.id !== not,
    );
    if (!piece || !isBoxed(piece)) return { x, y };
    const side = ways.findIndex((_, side) => {
      const at = toWorld(piece, sideOf(piece, side));
      return Math.hypot(at.x - x, at.y - y) < near;
    });
    return { x, y, piece: piece.id, ...(side >= 0 && { side }) };
  }
  newLink(from: End, to: End, id: number, z: number): Of<"link"> {
    const { color, stroke, dash, route, heads } = this.style;
    const dashed = dash && { dash };
    const look = { color, stroke, route, heads, ...dashed };
    return { type: "link", id, z, from, to, ...look };
  }

  // Correction
  /** Waits for a pause, because figures and letters need several lines. */
  drew(id: number, points: Point[]) {
    if (!this.correcting) return;
    this.pending.push({ id, points });
    this.timer = setTimeout(() => this.correct(), 650);
  }
  /** Corrects what was drawn since the last pause. */
  correct() {
    clearTimeout(this.timer);
    const strokes = this.pending;
    this.pending = [];
    if (!strokes.length) return;
    this.improve(
      cluster(strokes).map((group) => group.map(({ id }) => id)),
      this.enabled,
    );
  }
  /** Corrects every drawing in the selection by itself. */
  correctEach() {
    const drawings = this.pieces.flatMap((piece) =>
      piece.type === "shape" && piece.ink && !piece.figure
        ? [{ id: piece.id, points: strokesOf(piece).flat() }]
        : [],
    );
    this.improve(
      cluster(drawings).map((group) => group.map(({ id }) => id)),
      this.enabled.size ? this.enabled : everything,
      [...this.selection],
    );
  }
  private improve(
    groups: number[][],
    enabled: ReadonlySet<string>,
    keep: number[] = [],
  ) {
    const put: Piece[] = [];
    const drop: number[] = [];
    const seen: number[] = [];
    let name: string | null = null;
    for (const ids of groups) {
      const pieces = ids.flatMap((id) => this.scene.get(id) ?? []);
      if (!pieces.length) continue;
      const strokes = pieces.flatMap((piece) => strokesOf(piece));
      const { width, height } = this.scene.bounds(pieces);
      const small = Math.max(width, height) * this.view.scale < 14;
      const [best] = small ? [] : recognize(strokes, enabled);
      if (!best || best.distance >= limit) {
        seen.push(...ids);
        continue;
      }
      const whole = this.joined(pieces);
      put.push(this.attached(asFigure(whole, best)));
      drop.push(...ids.filter((id) => id !== whole.id));
      seen.push(whole.id);
      name = best.figure.name;
    }
    if (put.length) this.scene.commit(put, drop);
    this.select([...keep, ...seen]);
    this.corrected(name);
  }
  /** Makes one drawing of several. */
  private joined(pieces: Piece[]): Drawn {
    const [first] = pieces as Of<"shape">[];
    if (pieces.length === 1) return first;
    const strokes = pieces.flatMap((piece) => this.strokes(piece));
    const { angle: _, ...rest } = first;
    return drawn(strokes, rest);
  }
  private strokes = (piece: Piece) =>
    strokesOf(piece, this.scene.geometry(piece.id).ends);
  /** A drawn arrow holds on to what it touches. */
  private attached(piece: Drawn): Drawn {
    if (piece.type !== "link") return piece;
    const own = new Set(this.pending.map(({ id }) => id).concat(piece.id));
    const hold = ({ x, y }: End, other: End): End => {
      const target = this.scene.at(
        { x, y },
        24 / this.view.scale,
        (piece) =>
          isBoxed(piece) &&
          !own.has(piece.id) &&
          piece.type !== "frame" &&
          !(piece.type === "shape" && !piece.figure) &&
          !overlap(outerOf(piece), { ...other, width: 0, height: 0 }),
      );
      return target ? { x, y, piece: target.id } : { x, y };
    };
    return {
      ...piece,
      from: hold(piece.from, piece.to),
      to: hold(piece.to, piece.from),
    };
  }
  /** Whether the correction of the selection can be changed. */
  get correctable(): Drawn[] {
    const { pieces } = this;
    const fits = pieces.every(
      (x): x is Drawn => x.type === "shape" || (x.type === "link" && !!x.ink),
    );
    return fits && pieces.every((x) => !x.locked) ? (pieces as Drawn[]) : [];
  }
  /** Figures that resemble what the hand drew, the best one first. */
  similar(): Found[] {
    const known = new Set<string>();
    const strokes = this.correctable.flatMap((x) => this.strokes(x));
    if (!strokes.length || strokes.length > 60) return [];
    return (
      recognize(strokes, everything)
        .filter(({ distance }) => distance < limit * 2.5)
        // An ellipse, a zero and an O look the same. Enabled ones are meant first.
        .sort((a, b) => this.rank(a) - this.rank(b))
        .filter(({ figure: { d } }) => !known.has(d) && known.add(d))
        .slice(0, 6)
    );
  }
  private rank = ({ figure, distance }: Found) =>
    distance + (this.enabled.has(figure.id) ? 0 : 0.03);
  /** Shows the selection as another figure, or as it was drawn. */
  show(figure: Figure | null, found?: Found) {
    const pieces = this.correctable;
    if (!pieces.length) return;
    // Several loose drawings become one figure, finished ones change by themselves.
    const loose = pieces.every((x) => x.type === "shape" && !x.figure);
    const groups = figure && loose ? [this.joined(pieces)] : pieces;
    const next = groups.map((piece) => {
      const ends =
        piece.type === "link" ? this.scene.geometry(piece.id).ends : undefined;
      if (!figure) return asDrawn(piece, ends);
      return this.attached(
        asFigure(piece, { figure, axis: found?.axis }, ends),
      );
    });
    const kept = new Set(next.map(({ id }) => id));
    this.scene.commit(
      next,
      pieces.map(({ id }) => id).filter((id) => !kept.has(id)),
    );
    this.select(kept);
  }
  /** Arrows need a drawing that tells where they point. */
  offers = (figure: Figure) =>
    !pointsSomewhere(figure) || this.correctable.every((x) => x.ink);

  // Changes of the selection
  private change(run: (piece: Piece) => Piece) {
    const before = this.pieces.filter((piece) => !piece.locked);
    this.scene.commit(before.map(run));
    this.select(this.selection);
  }
  restyle(look: Look) {
    const keys = Object.keys(look) as (keyof Look)[];
    this.change((piece) => {
      const next: Record<string, unknown> = { ...piece };
      for (const key of keys)
        if ((styled[piece.type] as readonly string[]).includes(key)) {
          if (look[key] !== undefined) next[key] = look[key];
          else if (optional(piece, key)) delete next[key];
        }
      // The glyph on a tile stays white, so the tile takes the color.
      if (piece.type === "icon" && piece.tile && look.color)
        Object.assign(next, { tile: look.color, color: piece.color });
      const changed = next as Piece;
      if (changed.type === "table") return laid(changed);
      return changed.type === "text" ? fitted(changed) : changed;
    });
    const { style } = this;
    const {
      fill,
      letterColor,
      font,
      bold,
      italic,
      align,
      vertical,
      size,
      dark,
      ribbon,
      above,
      bare,
      ...rest
    } = look;
    const bordered = this.pieces.filter(hasBorder);
    if (bordered.some(({ type }) => type === "card"))
      for (const key of styled.card)
        if (key in look && (look[key] || key !== "fill"))
          Object.assign(style.card, { [key]: look[key] });
    // What comes next looks like what was changed last.
    const set = Object.fromEntries(
      keys
        .filter((key) => key === "letterColor" || boxed.includes(key as "size"))
        .map((key) => [key, look[key]]),
    );
    for (const type of new Set(this.pieces.map((x) => x.type))) {
      const kind = type === "pad" ? "note" : type;
      if (kind === "note" || kind === "text" || kind === "shape") {
        const { size: _, ...others } = set;
        if (kind === "text") delete others.vertical;
        Object.assign(style.letters[kind], kind === "note" ? set : others);
      }
      if (kind === "note" && fill) style.note = fill;
      if (kind === "shape" && "fill" in look) style.fill = fill;
      if ((kind === "shape" || kind === "text" || kind === "link") && size)
        style.size = size;
    }
    // Neither a new component nor a changed one should look like a stranger.
    if (this.pieces.some(({ type }) => type === "icon"))
      for (const key of caption)
        if (key in look)
          style.caption = only({ ...style.caption, [key]: look[key] });
    // The border of a note is no wish for the next line.
    if (bordered.length < this.pieces.length) Object.assign(style, rest);
  }
  /** Shows the captions of pictures or hides them. Without words they get some. */
  caption(shown: boolean, nameOf: (piece: Picture) => string) {
    this.change((piece) => {
      if (!isPicture(piece)) return piece;
      const { bare: _, ...rest } = piece;
      if (!shown) return piece.text ? { ...rest, bare: true } : piece;
      return { ...rest, text: piece.text || nameOf(piece) };
    });
    if (this.pieces.some(({ type }) => type === "icon"))
      this.style.caption = only({
        ...this.style.caption,
        bare: !shown || undefined,
      });
  }
  remove(ids: Iterable<number> = this.selection) {
    const gone = new Set(
      [...ids].filter((id) => {
        const piece = this.scene.get(id);
        return piece && !piece.locked;
      }),
    );
    // Links stay where they were when they lose what they held on to.
    const put = new Map<number, Of<"link">>();
    for (const id of gone)
      for (const other of this.scene.linksOf(id))
        if (!gone.has(other)) {
          const link = put.get(other) ?? (this.scene.get(other) as Of<"link">);
          put.set(
            other,
            this.loosened(link, (x) => gone.has(x)),
          );
        }
    this.scene.commit([...put.values()], [...gone]);
    this.select([]);
  }
  private loosened(link: Of<"link">, gone: (id: number) => boolean) {
    const [from, to] = this.scene.geometry(link.id).ends!;
    const end = (end: End, at: Point) =>
      end.piece && gone(end.piece) ? { x: at.x, y: at.y } : end;
    return { ...link, from: end(link.from, from), to: end(link.to, to) };
  }
  /** Gives copies new numbers, also where they refer to each other. */
  private renumbered(pieces: Piece[]) {
    const ids = new Map<number, number>();
    const other = (id: number) => {
      if (!ids.has(id)) ids.set(id, this.scene.nextId());
      return ids.get(id)!;
    };
    const known = new Set(pieces.map(({ id }) => id));
    return pieces.map((piece): Piece => {
      // Who makes a copy is its author.
      const { author: _, ...rest } = piece as Boxed;
      const next = {
        ...(rest as Piece),
        id: other(piece.id),
        z: piece.type === "frame" ? this.scene.below() : this.scene.above(),
        ...(piece.group && { group: other(piece.group) }),
      };
      if (next.type !== "link") return next;
      const end = ({ piece: held, side, ...at }: End): End =>
        held && known.has(held)
          ? { ...at, piece: other(held), ...(side !== undefined && { side }) }
          : at;
      return { ...next, from: end(next.from), to: end(next.to) };
    });
  }
  /** What the clipboard takes. Links keep only ends that are copied too. */
  copied(): Piece[] {
    const { pieces } = this;
    const ids = new Set(pieces.map(({ id }) => id));
    return pieces
      .sort((a, b) => a.z - b.z)
      .map((piece) =>
        piece.type === "link"
          ? this.loosened(piece, (id) => !ids.has(id))
          : piece,
      );
  }
  /** Leaves copies in place, within the open step. */
  copies(pieces: Piece[]) {
    const own = this.selection;
    this.selection = new Set(pieces.map(({ id }) => id));
    const copies = this.renumbered(this.copied());
    this.selection = own;
    this.scene.live(copies);
  }
  add(pieces: Piece[], by = 24) {
    const copies = this.renumbered(pieces).map((piece) => move(piece, by, by));
    this.use("select");
    this.scene.commit(copies);
    this.select(copies.map(({ id }) => id));
  }
  duplicate() {
    if (this.selection.size) this.add(this.copied());
  }
  paste(value: unknown) {
    const { success, data } = board.safeParse(value);
    if (!success || !data.length) return false;
    this.pastes++;
    this.add(data, this.pastes * 24);
    const box = this.scene.bounds(this.pieces);
    if (!overlap(this.view.box, box)) this.view.center(centerOf(box));
    return true;
  }
  /** Copies that are pasted again and again must not hide each other. */
  pastes = 0;
  group(on: boolean) {
    const group = this.scene.nextId();
    this.change((piece) => {
      const { group: _, ...rest } = piece;
      return (on ? { ...rest, group } : rest) as Piece;
    });
  }
  lock(on: boolean) {
    const { pieces } = this;
    this.scene.commit(
      pieces.map((piece) => {
        const { locked: _, ...rest } = piece;
        return (on ? { ...rest, locked: true } : rest) as Piece;
      }),
    );
    this.select(this.selection);
  }
  /** Lays the selection above or below everything, in its own order. */
  order(front: boolean) {
    const pieces = this.pieces.sort((a, b) => a.z - b.z || a.id - b.id);
    const z = new Map<number, number>();
    for (const { id } of front ? pieces : pieces.reverse())
      z.set(id, front ? this.scene.above() : this.scene.below());
    this.change((piece) => ({ ...piece, z: z.get(piece.id)! }));
  }
  nudge(x: number, y: number) {
    this.change((piece) => move(piece, x, y));
  }
  /** Resizes around the middle, without a pointer. */
  grow(by: number) {
    const center = centerOf(this.scene.bounds(this.pieces));
    this.change((piece) => {
      const next = scaled(piece, center, by);
      return next.type === "text" ? fitted(next) : next;
    });
  }
  /** Turns around the middle, without a pointer. Frames stay level. */
  turn(angle: number) {
    if (this.pieces.some((x) => x.type === "frame" || isLevel(x))) return;
    const center = centerOf(this.scene.bounds(this.pieces));
    this.change((piece) => turned(piece, center, angle));
  }
  /** Everything that moves along with pieces: what lies in a frame. */
  along(pieces: Piece[]) {
    const all = new Set(pieces);
    for (const frame of pieces)
      if (frame.type === "frame")
        for (const piece of this.inside(frame)) all.add(piece);
    return [...all];
  }
  private inside(frame: Of<"frame">) {
    const box = outerOf(frame);
    return this.scene
      .within(box)
      .filter(
        (x) => !x.locked && x !== frame && holds(box, this.scene.bounds([x])),
      );
  }
  /**
   * What is arranged as one: single pieces, groups, and frames with what is in
   * them. When only one group is chosen, its members are meant.
   */
  units(pieces = this.pieces): Piece[][] {
    const free = pieces.filter((x) => !x.locked);
    const held = new Set(
      free.flatMap((x) => (x.type === "frame" ? this.inside(x) : [])),
    );
    const units = new Map<number, Piece[]>();
    for (const piece of free) {
      if (held.has(piece)) continue;
      // Pieces and groups share their numbers.
      const key = piece.group ?? piece.id;
      const known = units.get(key);
      if (known) known.push(piece);
      else units.set(key, [piece]);
    }
    const all = [...units.values()];
    const single = all.length === 1 ? all[0].map((x) => [x]) : all;
    // Links follow what they hold on to.
    return single.filter((unit) => unit.some(isBoxed));
  }
  /** Moves units, each by its own way. */
  private spread(
    units: Piece[][],
    by: (unit: Piece[], i: number) => Point,
    add: Piece[] = [],
    drop: number[] = [],
  ) {
    const ways = units.map(by);
    // Undoing selects what a step changed, so those that stay belong to it too.
    const none = ways.every(({ x, y }) => !x && !y);
    const moved = none
      ? []
      : units.flatMap((unit, i) =>
          this.along(unit).map((piece) => move(piece, ways[i].x, ways[i].y)),
        );
    this.scene.commit([...add, ...moved], drop);
    this.select(this.selection);
  }
  align(edge: Edge) {
    const units = this.units();
    const all = this.scene.bounds(units.flat());
    const part = {
      left: 0,
      center: 0.5,
      right: 1,
      top: 0,
      middle: 0.5,
      bottom: 1,
    }[edge];
    const across = edge === "left" || edge === "center" || edge === "right";
    this.spread(units, (unit) => {
      const box = this.scene.bounds(unit);
      return across
        ? { x: all.x + (all.width - box.width) * part - box.x, y: 0 }
        : { x: 0, y: all.y + (all.height - box.height) * part - box.y };
    });
  }
  /** Makes the gaps between the pieces equal. */
  distribute(across: boolean) {
    const [at, size] = across
      ? (["x", "width"] as const)
      : (["y", "height"] as const);
    const rows = this.units()
      .map((unit) => ({ unit, box: this.scene.bounds(unit) }))
      .sort((a, b) => a.box[at] - b.box[at]);
    if (rows.length < 3) return;
    const start = rows[0].box[at];
    const end = Math.max(...rows.map(({ box }) => box[at] + box[size]));
    const used = rows.reduce((sum, { box }) => sum + box[size], 0);
    const gap = (end - start - used) / (rows.length - 1);
    let place = start;
    const ways = rows.map(({ box }) => {
      const way = place - box[at];
      place += box[size] + gap;
      return way;
    });
    this.spread(
      rows.map(({ unit }) => unit),
      (_, i) => (across ? { x: ways[i], y: 0 } : { x: 0, y: ways[i] }),
    );
  }
  /** Units row by row, as they are read now. */
  private inOrder(units: Piece[][]) {
    const boxes = new Map(units.map((x) => [x, this.scene.whole(x)]));
    const sorted = units.sort((a, b) => boxes.get(a)!.y - boxes.get(b)!.y);
    const rows: Piece[][][] = [];
    let low = -Infinity;
    for (const unit of sorted) {
      const { y, height } = boxes.get(unit)!;
      if (y < low) rows.at(-1)!.push(unit);
      else {
        rows.push([unit]);
        low = y + height / 2;
      }
    }
    return rows.flatMap((row) =>
      row.sort((a, b) => boxes.get(a)!.x - boxes.get(b)!.x),
    );
  }
  /** Lays the selection in rows and columns. */
  tidy() {
    const units = this.inOrder(this.units());
    const boxes = units.map((x) => this.scene.whole(x));
    const { x, y } = this.scene.whole(units.flat());
    const { places } = inGrid(boxes, 24, 0, 40);
    this.spread(units, (_, i) => ({
      x: x + places[i].x - boxes[i].x,
      y: y + places[i].y - boxes[i].y,
    }));
    this.reveal();
  }
  /** Lays what belongs together side by side. Returns the size of each cluster. */
  cluster(by: By, fragments: string[], nameOf?: (key: string) => string) {
    const chosen = this.pieces;
    // The frames of an earlier clustering go, unless they hold something else.
    const known = new Set(chosen);
    const old = this.frames.filter(
      (x) =>
        x.cluster &&
        !x.locked &&
        this.inside(x).every((y) => known.has(y) || !isBoxed(y)),
    );
    const gone = new Set<Piece>(old);
    const units = this.inOrder(this.units(chosen.filter((x) => !gone.has(x))));
    if (units.length < 2) return [];
    const { x, y } = this.scene.whole(units.flat());
    const says = (x: Piece) => (x.type === "card" ? this.renderer.live(x) : x);
    const clusters = clustersOf(units, by, fragments, says).map(
      ([key, units]) => {
        const boxes = units.map((unit) => this.scene.whole(unit));
        return { key, units, boxes, ...inGrid(boxes, 24, 0, 40) };
      },
    );
    // Frames need room for their names.
    const edge = 28;
    const columns = clusters.length < 5 ? clusters.length : 0;
    const { places } = inGrid(clusters, nameOf ? 100 : 80, columns);
    const ways = new Map<Piece[], Point>();
    const frames: Piece[] = [];
    clusters.forEach(({ key, units, boxes, width, height, ...inner }, i) => {
      const at = { x: x + places[i].x, y: y + places[i].y };
      units.forEach((unit, j) =>
        ways.set(unit, {
          x: at.x + inner.places[j].x - boxes[j].x,
          y: at.y + inner.places[j].y - boxes[j].y,
        }),
      );
      if (nameOf)
        frames.push({
          type: "frame",
          id: this.scene.nextId(),
          z: this.scene.below(),
          x: at.x - edge,
          y: at.y - edge,
          width: width + edge * 2,
          // Reactions can come below the last row.
          height: height + edge * 2 + 12,
          text: nameOf(key),
          cluster: true,
        });
    });
    this.selection = new Set(units.flat().map(({ id }) => id));
    this.spread(
      units,
      (unit) => ways.get(unit)!,
      frames,
      old.map(({ id }) => id),
    );
    this.reveal();
    return clusters.map(({ key, units }) => ({ key, count: units.length }));
  }
  /** Shows the selection when a part of it left the view. */
  private reveal() {
    const box = this.scene.whole(this.pieces);
    if (!holds(this.view.box, box)) this.view.fit(grown(box, 60));
  }
  /** Puts a label on the selection, or takes it off. */
  mark(label: Label, on: boolean) {
    this.change((piece) => {
      if (piece.type === "link" || isLevel(piece)) return piece;
      const { labels = [], ...rest } = piece;
      const others = labels.filter(({ text }) => text !== label.text);
      if (on && others.length >= 20) return piece;
      const next = on ? [...others, label] : others;
      return { ...rest, ...(next.length && { labels: next }) } as Piece;
    });
  }
  /** Shows or hides who added the selection. */
  sign(on: boolean) {
    this.change((piece) => {
      if (piece.type === "link") return piece;
      const { signed: _, ...rest } = piece;
      return (on ? { ...rest, signed: true } : rest) as Piece;
    });
  }
  /** Joins the selected pieces with links, one after another. */
  connect() {
    const ids = this.pieces.filter(isBoxed);
    const end = ({ id: piece, x, y }: Boxed): End => ({ x, y, piece });
    const links = ids
      .slice(1)
      .map((piece, i) =>
        this.newLink(
          end(ids[i]),
          end(piece),
          this.scene.nextId(),
          this.scene.above(),
        ),
      );
    this.scene.commit(links);
    this.select(links.map(({ id }) => id));
  }

  // Sticky notes
  /** Takes the next note from a stack and lays it beside. */
  takeNext() {
    const { scene } = this;
    const [pad] = this.pieces;
    if (pad?.type !== "pad" || pad.locked) return;
    const { note, rest } = takeOff(pad, scene.nextId(), scene.above());
    const step = pad.width + 24;
    const at = { x: pad.x + step, y: pad.y };
    const taken = () =>
      scene
        .within(grown({ ...at, width: pad.width, height: pad.height }, -4))
        .some((x) => isBoxed(x) && x.type !== "frame");
    for (let i = 0; i < 60 && taken(); i++) at.x += step;
    const next = shifted(note, at.x - pad.x, 0);
    scene.commit(rest ? [rest, next] : [next], rest ? [] : [pad.id]);
    this.renderer.sheets.fly(next.id, { x: pad.x - at.x, y: 0 });
    this.select([rest ? rest.id : next.id]);
    return next;
  }
  endless(on: boolean) {
    this.change((piece) => {
      if (piece.type !== "pad") return piece;
      const { endless: _, ...rest } = piece;
      return on ? { ...rest, endless: true } : rest;
    });
  }
  /** Adds many notes at once, in a grid or as one stack. */
  addNotes(texts: string[], { stack = false, colors = [this.style.note] }) {
    const { scene } = this;
    if (!texts.length) return;
    const [side, gap] = [180, 20];
    const across = stack ? 1 : Math.ceil(Math.sqrt(texts.length * 1.5));
    const down = stack ? 1 : Math.ceil(texts.length / across);
    const width = across * (side + gap) - gap;
    const height = down * (side + gap) - gap;
    const area = this.free(width, height);
    const look = lettersOf(this.style.letters.note);
    const box = { width: side, height: side, ...look };
    let id = scene.nextId();
    const [first, ...others] = texts;
    const pieces: Piece[] = stack
      ? [
          {
            ...box,
            type: "pad",
            id,
            z: scene.above(),
            x: area.x,
            y: area.y,
            fill: colors[0],
            ...(first && { text: first }),
            notes: others,
          },
        ]
      : texts.map((text, i) => ({
          ...box,
          type: "note",
          id: id++,
          z: scene.above() + i,
          x: area.x + (i % across) * (side + gap),
          y: area.y + Math.floor(i / across) * (side + gap),
          fill: colors[i % colors.length],
          ...(text && { text }),
        }));
    this.put(pieces);
  }
  /** A place in the middle, or beside everything when it would cover things. */
  private free(width: number, height: number) {
    const { scene, view } = this;
    const middle = centerOf(view.free);
    const area = {
      x: round(middle.x - width / 2, 1),
      y: round(middle.y - height / 2, 1),
      width,
      height,
    };
    if (scene.within(area).some((x) => x.type !== "frame")) {
      const { x, width } = scene.bounds(scene.all());
      area.x = round(x + width + 60, 1);
    }
    return area;
  }
  private put(pieces: Piece[]) {
    this.use("select");
    this.scene.commit(pieces);
    this.select(pieces.map((x) => x.id));
    if (!holds(this.view.free, this.scene.bounds(pieces))) this.fit(true);
  }
  /** Places an interface component around a point, or in the middle. */
  addComponent(
    ui: { component: string; text?: string; width: number; height: number },
    point?: Point,
  ) {
    const { width, height, text, component } = ui;
    const { x, y } = point
      ? { x: point.x - width / 2, y: point.y - height / 2 }
      : this.free(width, height);
    const { color } = this.style;
    this.put([
      {
        type: "ui",
        id: this.scene.nextId(),
        z: this.scene.above(),
        x: round(x, 1),
        y: round(y, 1),
        width,
        height,
        component,
        color,
        ...(text && { text }),
      },
    ]);
  }
  /** Places a card around a point, or in the middle. */
  addCard(card: Partial<Card>, point?: Point) {
    const { width, height } = cardSize;
    const { x, y } = point
      ? { x: point.x - width / 2, y: point.y - height / 2 }
      : this.free(width, height);
    const id = this.scene.nextId();
    const look = { ...only(this.style.card), ...card } as Card;
    const place = { x: round(x, 1), y: round(y, 1), width, height };
    this.put([{ ...look, ...place, type: "card", id, z: this.scene.above() }]);
    return id;
  }
  /** Gives one piece new values. Empty ones are left out. */
  update(id: number, values: object) {
    const piece = this.scene.get(id);
    if (!piece || piece.locked) return;
    this.scene.commit([only({ ...piece, ...values }) as Piece]);
    this.select(this.selection);
  }
  /** The piece whose sign of a link is at a point. */
  signed(point: Point) {
    const { scene, view } = this;
    const near = Math.max(signSize, 11 / view.scale);
    const found = scene.at(point, 26, (piece) => {
      if (!isBoxed(piece) || !piece.href) return false;
      const at = toWorld(piece, signAt(piece));
      return Math.hypot(at.x - point.x, at.y - point.y) < near;
    });
    const top = found && scene.at(point);
    return top && top.z > found.z ? undefined : found;
  }
  /** The page adds the reaction of the person, or takes it back. */
  react = (_id: number, _emoji: string) => {};
  /** The page opens the address. */
  follow = (_piece: Piece) => {};
  /** Places a mind map, and chooses its center. */
  addMind(map: MindData, point?: Point) {
    const start = { ...map, x: 0, y: 0, width: 1, height: 1 };
    const { width, height } = settled(start);
    const { x, y } = point
      ? { x: point.x - width / 2, y: point.y - height / 2 }
      : this.free(width, height);
    const id = this.scene.nextId();
    const place = { x: round(x, 1), y: round(y, 1), width, height };
    this.put([{ ...map, ...place, type: "mind", id, z: this.scene.above() }]);
    this.mind.pick([map.topics[0].id]);
    return id;
  }
  /** Places a table, and chooses its first cell. */
  addTable(
    look: Omit<Table, "id" | "z" | "x" | "y" | "width" | "height" | "type">,
    point?: Point,
  ) {
    const id = this.scene.nextId();
    const table = laid({
      ...look,
      ...{ type: "table", id, z: this.scene.above() },
      ...{ x: 0, y: 0, width: 1, height: 1 },
    } as Table);
    const { width, height } = table;
    const { x, y } = point
      ? { x: point.x - width / 2, y: point.y - height / 2 }
      : this.free(width, height);
    this.put([laid({ ...table, x: round(x, 1), y: round(y, 1) })]);
    this.table.pickCell({ row: 0, column: 0 });
    return id;
  }
  /** Places pictures in a row, around a point if there is one. */
  addImages(
    images: {
      asset: string;
      width: number;
      height: number;
      /** Only documents have pages. */
      pages?: number;
    }[],
    point?: Point,
  ) {
    if (!images.length) return;
    const gap = 24;
    const sized = images.map(({ asset, width, height, pages }) => {
      const most = pages ? 720 : 480;
      const by = Math.min(1, most / Math.max(width, height));
      const side = (x: number) => Math.max(8, round(x * by, 1));
      return { asset, pages, width: side(width), height: side(height) };
    });
    const width = sized.reduce((sum, x) => sum + x.width + gap, -gap);
    const height = Math.max(...sized.map((x) => x.height));
    let { x, y } = point
      ? { x: point.x - width / 2, y: point.y - height / 2 }
      : this.free(width, height);
    let id = this.scene.nextId();
    let z = this.scene.above();
    this.put(
      sized.map(({ pages, ...image }): Piece => {
        const own = { ...image, id: id++, z: z++ };
        const piece = pages
          ? { ...own, type: "pdf" as const, page: 1, pages }
          : { ...own, type: "image" as const };
        const at = { x: round(x, 0.5), y: round(y, 0.5) };
        x += image.width + gap;
        return { ...piece, ...at };
      }),
    );
  }
  /** Shows another page of a document, which stays as wide as it was. */
  turnPage(id: number, { page, width, height }: Sized) {
    const piece = this.scene.get(id);
    if (piece?.type !== "pdf" || piece.page === page) return;
    const high = round((piece.width * height) / width, 1);
    this.update(id, { page, height: Math.max(8, high) });
  }
  /** Lays pages of a document beside it, as objects of their own. */
  layPages(id: number, pages: Sized[]) {
    const from = this.scene.get(id);
    if (from?.type !== "pdf" || !pages.length) return;
    const { asset, width } = from;
    const gap = 24;
    const columns = Math.min(10, Math.ceil(Math.sqrt(pages.length * 1.5)));
    const left = from.x + width + gap * 2;
    let next = this.scene.nextId();
    let z = this.scene.above();
    let y = from.y;
    const put: Piece[] = [];
    for (let i = 0; i < pages.length; i += columns) {
      const row = pages.slice(i, i + columns).map((page, column) => ({
        ...{ type: "pdf" as const, id: next++, z: z++ },
        ...{ asset, page: page.page, pages: from.pages },
        ...{ x: left + column * (width + gap), y, width },
        height: Math.max(8, round((width * page.height) / page.width, 1)),
      }));
      y += Math.max(...row.map((x) => x.height)) + gap;
      put.push(...row);
    }
    this.put(put);
  }

  // Text
  newText(point: Point) {
    const { color, size } = this.style;
    const id = this.scene.nextId();
    const piece = fitted({
      type: "text",
      id,
      z: this.scene.above(),
      x: point.x,
      y: point.y - (size * 1.25) / 2,
      width: 1,
      height: 1,
      text: "",
      size,
      ...lettersOf(this.style.letters.text),
      color,
    });
    this.scene.live([piece]);
    this.use("select");
    this.write(id);
  }
  /** Opens the fields of a card, which the page shows. */
  opened = (_card: Card) => {};
  /** Opens a document to read it. */
  reads = (_piece: Of<"pdf">) => {};
  write(id: number, point?: Point) {
    const piece = this.scene.get(id);
    if (piece?.type === "pdf" && point && isInside(piece, point))
      return this.reads(piece);
    if (!piece || piece.locked) return;
    if (piece.type === "mind") return void this.mind.open(piece, point);
    if (piece.type === "table") return void this.table.open(piece, point);
    this.select([id]);
    if (piece.type === "card") {
      this.scene.settle();
      return this.opened(piece);
    }
    if (isPicture(piece) && piece.bare) {
      const { bare: _, ...shown } = piece;
      this.scene.live([shown]);
    }
    this.writing = this.renderer.editing = id;
    this.hovered = undefined;
    // The field above the board shows the text now.
    this.scene.repaint(id);
  }
  /** Follows the typing, so the piece grows with its text. */
  type(text: string) {
    const piece = this.scene.get(this.writing);
    if (!piece) return;
    if (piece.type === "mind") return this.mind.type(text);
    if (piece.type === "table") return this.table.type(text);
    const next = { ...piece, text: text.slice(0, 5000) } as Piece;
    if (!text && next.type !== "text") delete next.text;
    this.scene.live([next.type === "text" ? fitted(next) : next]);
  }
  wrote() {
    const piece = this.scene.get(this.writing);
    this.writing = this.renderer.editing = null;
    if (!piece) return;
    if (piece.type === "mind") this.mind.wrote();
    if (piece.type === "table") this.table.wrote();
    if (piece.type === "text" && !piece.text.trim())
      this.scene.live([], [piece.id]);
    else this.scene.repaint(piece.id);
    this.scene.settle();
    this.select(this.selection);
  }

  // View
  fit(selection = false) {
    const pieces = selection ? this.pieces : this.scene.all();
    const boxes = pieces.length ? [this.scene.bounds(pieces)] : [];
    if (this.boundary && !selection) boxes.push(this.boundary);
    if (boxes.length) this.view.fit(boundsOf(boxes.flatMap(cornersOf)));
    else {
      this.view.scale = 1;
      this.view.center({ x: 0, y: 0 });
    }
  }
  setFormat(format?: Format) {
    this.format = format;
    if (format) {
      this.region = this.scene.size
        ? around(format, this.scene.bounds(this.scene.all()))
        : { x: 0, y: 0, scale: 1 };
      this.fit();
    }
    this.refresh();
  }
  get frames() {
    return this.scene.all().filter((x) => x.type === "frame");
  }
  /** Gives the frames of a presentation their places. */
  orderSlides(ids: number[]) {
    const put = ids.flatMap((id, slide) => {
      const frame = this.scene.get(id);
      return frame?.type === "frame" && frame.slide !== slide
        ? { ...frame, slide }
        : [];
    });
    if (put.length) this.scene.commit(put);
  }
  /** Leaves a frame out of presentations, or takes it in again. */
  skipSlide(id: number, skip: boolean) {
    const frame = this.scene.get(id);
    if (frame?.type !== "frame") return;
    const { skip: _, ...rest } = frame;
    this.scene.commit([skip ? { ...rest, skip } : rest]);
  }
  frameName(id: number) {
    const known = this.scene.get(id);
    return known?.type === "frame"
      ? known.text
      : this.titled(this.frames.length + 1);
  }
  /** Puts a new piece into the middle of the view, without a pointer. */
  insert(
    tool: "shape" | "note" | "text" | "frame" | "icon" | "card",
    given?: Point,
  ) {
    let point = given ?? centerOf(this.view.box);
    this.use(tool);
    if (tool === "card" && !given) {
      const { width, height } = cardSize;
      // A card that is filled in gets higher.
      const area = this.free(width, height * 2);
      point = { x: area.x + width / 2, y: area.y + height };
      const seen = { ...area, height };
      if (!holds(this.view.box, seen)) this.view.center(point);
    }
    const taken = this.scene.all().filter(isBoxed).map(centerOf);
    const near = (at: Point) =>
      Math.hypot(at.x - point.x, at.y - point.y) * this.view.scale < 12;
    // Beside what was inserted just before, so nothing is hidden.
    const icon = tool === "icon";
    while (taken.some(near))
      point = icon
        ? { x: point.x + 140, y: point.y }
        : {
            x: point.x + 24 / this.view.scale,
            y: point.y + 24 / this.view.scale,
          };
    const press = {
      point,
      points: [point],
      shift: false,
      alt: false,
      free: false,
    };
    this.down(press);
    this.up(press);
  }
  go(undo: boolean) {
    this.correct();
    const ids = undo ? this.scene.undo() : this.scene.redo();
    this.select(this.tool === "select" ? ids : []);
  }
  clear() {
    this.scene.commit(
      [],
      this.scene.all().map(({ id }) => id),
    );
    this.select([]);
  }
}
