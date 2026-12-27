import { cornersOf, type Box, type Point } from "./path";
import { iconPicture, loadIcon } from "./icons";
import { captionOf, roundness, type Picture } from "./caption";
import { cardUi, type Card } from "./cards";
import type { Mark } from "./marks";
import { left, under } from "./pads";
import { paintSheet, shade, Sheets } from "./peel";
import {
  geometryOf,
  lettersAt,
  inkColor,
  readable,
  signAt,
  signSize,
  strip,
  toWorld,
  type Boxed,
  type Geometry,
  type Lettered,
  type Of,
  type Piece,
} from "./pieces";
import { paintMind } from "./mind/painter";
import { keyOf, paintLock, paperEdge, Papers } from "./papers";
import { Pictures } from "./pictures";
import type { Scene } from "./scene";
import type { Grips } from "./table/grips";
import type { Place } from "./table/layout";
import { paintTable } from "./table/painter";
import type { Guide } from "./snap";
import { dashes } from "./markup";
import { signColor, signPath } from "./svg";
import { faceOf, lineHeight, type Align, type Face } from "./text";
import { UiPainter } from "./ui-painter";
import type { View } from "./view";

export type Pen = { color: string; stroke: number; soft?: boolean };
export type Handle = {
  kind: "resize" | "rotate" | "from" | "to" | "link";
  point: Point;
  x: number;
  y: number;
  cursor: string;
};
/** What lies above the pieces. All places are those of the board. */
export type Overlay = {
  outlines: Point[][];
  frame?: Point[];
  handles: Handle[];
  hover?: Piece;
  marquee?: Box;
  /** What is chosen inside of a mind map, and what the pointer is on. */
  chosen?: Box[];
  near?: Box;
  /** Topics that are being moved, and where they would go. */
  drop?: { boxes: Box[]; near?: Box; line?: [Point, Point] };
  guides: Guide[];
  /** The bars at the edges of a table. */
  grips?: Grips;
  /** The edges of the format, and how much should stay free inside. */
  boundary?: Box & { free?: number };
};
type Area = { left: number; top: number; right: number; bottom: number };
type Shown = { k: number; px: number; py: number };
const accent = "#0f968b";
let arrowPath: Path2D | undefined;
const arrow = () => (arrowPath ??= new Path2D(signPath));
const iconKey = ({ icon, color, tile }: Of<"icon">) =>
  [icon, color, tile].join();

/**
 * Paints on two layers. The lower one holds the pieces, repaints only what
 * changed and is shifted as a picture when the board is panned. The upper one
 * holds what follows the pointer.
 */
export class Renderer {
  /** The card with what its ticket or feature says now. */
  live = (card: Card) => card;
  private lower: CanvasRenderingContext2D;
  private upper: CanvasRenderingContext2D;
  private ratio = 1;
  private dirty: Area[] = [];
  private frame = 0;
  private shown: Shown = { k: 0, px: 0, py: 0 };
  /** A picture of the board, stretched while zooming is too fast to paint. */
  private rough?: { canvas: HTMLCanvasElement; at: Shown };
  private cost = 0;
  private zoomed = 0;
  private pen?: Pen & { points: Point[]; done: number };
  /** The piece whose text is being edited in a field above the board. */
  editing: number | null = null;
  /** The topic of a map whose words are in that field. */
  topic: () => number | undefined = () => undefined;
  /** The same for the cell of a table. */
  cell: () => Place | undefined = () => undefined;
  /** What is seen of the board while it is presented. */
  show?: {
    /** Only these objects are there. */
    shows?: ReadonlySet<number>;
    /** These are clear, and the others fade. */
    clear?: ReadonlySet<number>;
    /** The same for the topics of a map. */
    light?: ReadonlySet<number>;
    /** Nothing outside of it is seen. */
    clip?: Box;
  };
  private box: Box = { x: 0, y: 0, width: 0, height: 0 };
  sheets: Sheets;
  uis: UiPainter;
  pictures = new Pictures((keys) => {
    for (const piece of this.scene.all())
      if (
        (piece.type === "icon" && keys.has(iconKey(piece))) ||
        ((piece.type === "image" || piece.type === "pdf") &&
          keys.has(keyOf(piece))) ||
        (piece.type === "mind" &&
          piece.topics.some(
            ({ image, icon }) => icon || (image && keys.has(image.asset)),
          ))
      )
        this.scene.repaint(piece.id);
  });
  papers = new Papers((asset, page) => {
    for (const x of this.scene.all())
      if (x.type === "pdf" && x.asset === asset && x.page === (page ?? x.page))
        this.scene.repaint(x.id);
  });
  /** Where the picture of an asset is. The page knows it. */
  addressOf: (asset: string) => string | undefined = () => undefined;
  overlay: () => Overlay = () => ({ outlines: [], handles: [], guides: [] });
  /** Runs once per frame in which something changed. */
  painted = () => {};

  constructor(
    base: HTMLCanvasElement,
    top: HTMLCanvasElement,
    private scene: Scene,
    private view: View,
  ) {
    this.lower = base.getContext("2d")!;
    this.upper = top.getContext("2d")!;
    this.uis = new UiPainter(base.parentElement!, (id) => scene.repaint(id));
    this.sheets = new Sheets((id) => {
      scene.repaint(id);
      this.refresh();
    });
    scene.changed = (areas) => {
      for (const area of areas) this.invalidate(area);
    };
    view.changed = () => {
      this.zoomed = performance.now();
      this.refresh();
    };
  }
  resize(width: number, height: number, ratio: number) {
    this.ratio = ratio;
    // The middle stays in the middle.
    if (this.view.width) {
      this.view.x += (this.view.width - width) / 2 / this.view.scale;
      this.view.y += (this.view.height - height) / 2 / this.view.scale;
    }
    this.view.width = width;
    this.view.height = height;
    for (const { canvas } of [this.lower, this.upper]) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    this.shown.k = 0;
    // A cleared canvas must not be seen, so this does not wait for a frame.
    this.paint();
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.pictures.stop();
    this.papers.stop();
    this.uis.stop();
  }
  refresh = () => {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.paint();
    });
  };
  /** Paints everything once more. */
  again() {
    const { width, height } = this.lower.canvas;
    this.mark({ left: 0, top: 0, right: width, bottom: height });
    this.refresh();
  }
  private invalidate({ x, y, width, height }: Box) {
    const { k, px, py } = this.shown;
    // Whole pixels, because half painted edges would add up.
    this.mark({
      left: Math.floor(x * k) - px - 1,
      top: Math.floor(y * k) - py - 1,
      right: Math.ceil((x + width) * k) - px + 1,
      bottom: Math.ceil((y + height) * k) - py + 1,
    });
    this.refresh();
  }
  private mark(area: Area) {
    const { width, height } = this.lower.canvas;
    const { left, top, right, bottom } = area;
    if (right <= 0 || bottom <= 0 || left >= width || top >= height) return;
    this.dirty.push(area);
    if (this.dirty.length > 8)
      this.dirty = [
        this.dirty.reduce((a, b) => ({
          left: Math.min(a.left, b.left),
          top: Math.min(a.top, b.top),
          right: Math.max(a.right, b.right),
          bottom: Math.max(a.bottom, b.bottom),
        })),
      ];
  }
  private paint() {
    const { x, y, scale } = this.view;
    const k = scale * this.ratio;
    const next = { k, px: Math.round(x * k), py: Math.round(y * k) };
    if (this.lower.canvas.width) this.follow(next);
    this.decorate();
    this.painted();
  }
  /** Brings the lower layer to another place or size of the board. */
  private follow(next: Shown) {
    const { canvas } = this.lower;
    const whole = {
      left: 0,
      top: 0,
      right: canvas.width,
      bottom: canvas.height,
    };
    const { shown } = this;
    if (next.k !== shown.k || this.rough) {
      const wait = 90 - (performance.now() - this.zoomed);
      if (shown.k && this.cost > 9 && wait > 0) {
        this.stretch(next);
        setTimeout(this.refresh, wait + 5);
        return;
      }
      this.rough = undefined;
      this.shown = next;
      this.dirty = [whole];
      const start = performance.now();
      this.repaint();
      this.cost = performance.now() - start;
      return;
    }
    const [dx, dy] = [shown.px - next.px, shown.py - next.py];
    if (dx || dy) {
      this.shown = next;
      const { width, height } = canvas;
      this.lower.setTransform(1, 0, 0, 1, 0, 0);
      this.lower.globalCompositeOperation = "copy";
      this.lower.drawImage(canvas, dx, dy);
      this.lower.globalCompositeOperation = "source-over";
      this.dirty = this.dirty.map((area) => ({
        left: area.left + dx,
        top: area.top + dy,
        right: area.right + dx,
        bottom: area.bottom + dy,
      }));
      if (dx > 0) this.mark({ ...whole, right: dx });
      if (dx < 0) this.mark({ ...whole, left: width + dx });
      if (dy > 0) this.mark({ ...whole, bottom: dy });
      if (dy < 0) this.mark({ ...whole, top: height + dy });
    }
    this.repaint();
  }
  private stretch(next: Shown) {
    const { canvas } = this.lower;
    if (!this.rough) {
      const copy = document.createElement("canvas");
      copy.width = canvas.width;
      copy.height = canvas.height;
      copy.getContext("2d")!.drawImage(canvas, 0, 0);
      this.rough = { canvas: copy, at: this.shown };
    }
    const { at, canvas: copy } = this.rough;
    const by = next.k / at.k;
    this.lower.setTransform(1, 0, 0, 1, 0, 0);
    this.lower.clearRect(0, 0, canvas.width, canvas.height);
    this.lower.drawImage(
      copy,
      at.px * by - next.px,
      at.py * by - next.py,
      copy.width * by,
      copy.height * by,
    );
  }
  private repaint() {
    const context = this.lower;
    const { k, px, py } = this.shown;
    const areas = this.dirty;
    this.dirty = [];
    for (const area of areas) {
      const left = Math.max(0, area.left);
      const top = Math.max(0, area.top);
      const width = Math.min(context.canvas.width, area.right) - left;
      const height = Math.min(context.canvas.height, area.bottom) - top;
      if (width <= 0 || height <= 0) continue;
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.beginPath();
      context.rect(left, top, width, height);
      context.clip();
      context.clearRect(left, top, width, height);
      context.lineCap = context.lineJoin = "round";
      const box = {
        x: (left + px) / k,
        y: (top + py) / k,
        width: width / k,
        height: height / k,
      };
      this.box = box;
      const { shows, clear, clip } = this.show ?? {};
      if (clip) {
        const { x, y, width, height } = clip;
        context.beginPath();
        context.rect(x * k - px, y * k - py, width * k, height * k);
        context.clip();
      }
      const draw = (piece: Piece) =>
        this.draw(context, piece, this.scene.geometry(piece.id));
      const seen = this.scene
        .within(box)
        .filter(({ id }) => !shows || shows.has(id));
      if (!clear) seen.forEach(draw);
      else {
        seen.filter(({ id }) => !clear.has(id)).forEach(draw);
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.fillStyle = "rgb(255 255 255 / 86%)";
        context.fillRect(left, top, width, height);
        seen.filter(({ id }) => clear.has(id)).forEach(draw);
      }
      context.restore();
    }
  }
  private draw(
    context: CanvasRenderingContext2D,
    piece: Piece,
    geometry: Geometry,
  ) {
    const { k, px, py } = this.shown;
    if (piece.type === "link") {
      context.setTransform(k, 0, 0, k, -px, -py);
      this.outline(context, piece, geometry);
      if (geometry.heads) {
        geometry.tips ??= new Path2D(geometry.heads);
        context.fillStyle = piece.color;
        context.fill(geometry.tips);
      }
      if (geometry.text.length && piece.id !== this.editing) {
        const { x, y } = geometry.middle!;
        // White around the letters keeps them readable on the line.
        this.write(context, geometry, x, y, piece.color, "center", true);
      }
      return;
    }
    // The upper layer shows it while it moves.
    if (piece.id === this.sheets.flying) return;
    this.enter(context, piece, k, px, py);
    this.body(context, piece, geometry, k);
    const marks = this.scene.marks(piece.id);
    if (marks.length) this.marks(context, marks, k);
    if (piece.href && k * signSize > 3) this.sign(context, piece);
  }
  private body(
    context: CanvasRenderingContext2D,
    piece: Boxed,
    geometry: Geometry,
    k: number,
  ) {
    const { width, height } = piece;
    const words = piece.id !== this.editing;
    if (piece.type === "shape") {
      if (Math.max(width, height) * k < 2) {
        context.fillStyle = piece.color;
        return context.fillRect(0, 0, width, height);
      }
      if (piece.soft) context.globalAlpha = 0.4;
      if (piece.fill && geometry.closed) {
        geometry.path ??= new Path2D(geometry.d);
        context.fillStyle = piece.fill;
        context.fill(geometry.path);
      }
      this.outline(context, piece, geometry);
      context.globalAlpha = 1;
      if (words) this.words(context, piece, geometry);
    } else if (piece.type === "note") {
      context.fillStyle = "rgb(23 48 42 / 10%)";
      context.fillRect(2, 5, width - 4, height);
      context.fillStyle = piece.fill;
      context.fillRect(0, 0, width, height);
      const { color = inkColor, stroke, dash } = piece;
      if (stroke) this.outline(context, { color, stroke, dash }, geometry);
      if (words) this.words(context, piece, geometry);
    } else if (piece.type === "pad")
      this.stack(context, piece, geometry, words);
    else if (piece.type === "icon") {
      const source = async () => {
        const data = await loadIcon(piece.icon);
        return data && iconPicture(data, piece);
      };
      this.picture(context, piece, iconKey(piece), source);
      this.ribbon(context, piece, geometry);
      if (words) this.words(context, piece, geometry);
    } else if (piece.type === "image") {
      const source = async () => this.addressOf(piece.asset);
      this.picture(context, piece, piece.asset, source);
      this.ribbon(context, piece, geometry);
      if (words) this.words(context, piece, geometry);
    } else if (piece.type === "pdf") {
      this.paper(context, piece);
      this.ribbon(context, piece, geometry);
      if (words) this.words(context, piece, geometry);
    } else if (piece.type === "ui" || piece.type === "card") {
      const ui = piece.type === "ui" ? piece : cardUi(this.live(piece));
      const picture = this.uis.get(piece.id, ui, this.shown.k);
      if (picture) context.drawImage(picture, 0, 0, width, height);
      else this.gap(context, piece);
    } else if (piece.type === "mind") {
      this.mind(context, piece, k);
    } else if (piece.type === "table") {
      const { x, y, width, height } = this.box;
      const box = { x: x - piece.x, y: y - piece.y, width, height };
      const hidden = words ? undefined : this.cell();
      paintTable(context, piece, box, k, hidden);
    } else if (piece.type === "text") {
      if (words) this.words(context, piece, geometry);
    } else {
      context.fillStyle = "white";
      context.fillRect(0, 0, width, height);
      context.strokeStyle = "#bccdc7";
      context.lineWidth = 1.5;
      context.strokeRect(0, 0, width, height);
      if (words) this.write(context, geometry, 0, -14, "#506460", "left");
    }
  }
  private mind(
    context: CanvasRenderingContext2D,
    piece: Of<"mind">,
    k: number,
  ) {
    const { px, py } = this.shown;
    const { box } = this;
    const { x, y, scale = 1 } = piece;
    paintMind(piece, {
      context,
      k,
      x: x * k - px,
      y: y * k - py,
      box: {
        x: (box.x - x) / scale,
        y: (box.y - y) / scale,
        width: box.width / scale,
        height: box.height / scale,
      },
      hidden: piece.id === this.editing ? this.topic() : undefined,
      light: this.show?.light,
      picture: (mark, k) => {
        const icon = mark.type === "icon";
        const source = async () => {
          if (!icon) return this.addressOf(mark.asset);
          const data = await loadIcon(mark.icon);
          return data && iconPicture(data, mark);
        };
        const key = icon ? mark.icon + mark.color : mark.asset;
        this.picture(context, mark, key, source, k);
      },
    });
  }
  private marks(context: CanvasRenderingContext2D, marks: Mark[], k: number) {
    context.textAlign = "left";
    for (const mark of marks) {
      const { x, y, width, height, size } = mark;
      if (mark.fill) {
        context.fillStyle = mark.fill;
        context.beginPath();
        context.roundRect(x, y, width, height, height * 0.3);
        context.fill();
        if (mark.edge) {
          context.strokeStyle = mark.edge;
          context.lineWidth = size / 11;
          context.stroke();
        }
      }
      // Nobody can read it that small.
      if (size * k < 3) continue;
      context.font = faceOf(mark, size);
      context.fillStyle = mark.color;
      context.fillText(mark.text, x + mark.inset, y + height / 2 + size * 0.35);
    }
  }
  /** Shows that a piece leads somewhere. */
  private sign(context: CanvasRenderingContext2D, piece: Boxed) {
    const { x, y } = signAt(piece);
    context.translate(x, y);
    context.fillStyle = signColor;
    context.beginPath();
    context.arc(0, 0, signSize, 0, 7);
    context.fill();
    context.strokeStyle = "white";
    context.lineWidth = 1.8;
    context.stroke(arrow());
  }
  /** The color behind a caption. */
  private ribbon(
    context: CanvasRenderingContext2D,
    piece: Picture,
    geometry: Geometry,
  ) {
    const box = piece.ribbon && captionOf(piece, geometry);
    if (!box) return;
    context.fillStyle = piece.ribbon!;
    context.beginPath();
    context.roundRect(box.x, box.y, box.width, box.height, roundness);
    context.fill();
  }
  /** What is seen while a picture is on its way. */
  private gap(
    context: CanvasRenderingContext2D,
    { width, height }: { width: number; height: number },
  ) {
    context.fillStyle = "#e6ecea";
    context.fillRect(0, 0, width, height);
  }
  private picture(
    context: CanvasRenderingContext2D,
    { width, height }: { width: number; height: number },
    key: string,
    source: () => Promise<string | undefined>,
    k = this.shown.k,
  ) {
    const size = Math.max(width, height) * k;
    const picture = this.pictures.get(key, source, size);
    if (picture) return context.drawImage(picture, 0, 0, width, height);
    this.gap(context, { width, height });
    if (!this.pictures.failed(key)) return;
    context.strokeStyle = "#8ea19a";
    context.lineWidth = Math.max(1, Math.min(width, height) / 40);
    context.beginPath();
    context.moveTo(width * 0.3, height * 0.3);
    context.lineTo(width * 0.7, height * 0.7);
    context.moveTo(width * 0.7, height * 0.3);
    context.lineTo(width * 0.3, height * 0.7);
    context.stroke();
  }
  /** The page of a document, or the picture of it that was saved. */
  private paper(context: CanvasRenderingContext2D, piece: Of<"pdf">) {
    const { asset, page, width, height } = piece;
    const size = Math.max(width, height) * this.shown.k;
    const sheet = this.papers.get(asset, page, size);
    if (sheet) context.drawImage(sheet, 0, 0, width, height);
    else if (this.papers.sealed.has(asset)) paintLock(context, piece);
    else if (this.papers.failed(asset, page)) {
      const key = keyOf(piece);
      this.picture(context, piece, key, async () => this.addressOf(key));
    } else this.gap(context, piece);
    context.strokeStyle = paperEdge;
    context.lineWidth = 1;
    context.strokeRect(0, 0, width, height);
  }
  /** A stack of notes. While its top one is lifted, the next one shows. */
  private stack(
    context: CanvasRenderingContext2D,
    pad: Of<"pad">,
    geometry: Geometry,
    words: boolean,
  ) {
    const { width, height, fill } = pad;
    const lifting = this.sheets.lifting?.id === pad.id;
    const next = lifting ? under(pad) : pad;
    const more = left(pad) - (lifting ? 1 : 0);
    const deep = Math.min(4, more);
    context.fillStyle = "rgb(23 48 42 / 10%)";
    context.fillRect(5, 8, width - 10, height + deep * 3 - 4);
    for (let i = deep; i > 0; i--) {
      context.fillStyle = shade(fill, i % 2 ? 0.8 : 0.9);
      context.fillRect(i * 0.8, i * 3, width - i * 1.6, height);
    }
    context.fillStyle = next ? fill : "#dfe7e3";
    context.fillRect(0, 0, width, height);
    if (next && words)
      this.words(context, next, next === pad ? geometry : geometryOf(next));
    context.fillStyle = next ? shade(fill, 0.9) : "#cbd7d2";
    context.fillRect(0, 0, width, height * strip);
    if (!next || height * this.shown.k < 60) return;
    const count = Number.isFinite(more) ? "× " + more : "∞";
    context.font = faceOf({ bold: true }, height * 0.075);
    context.textAlign = "right";
    context.fillStyle = readable(fill);
    context.globalAlpha = 0.65;
    context.fillText(count, width * 0.95, height * 0.1);
    context.globalAlpha = 1;
  }
  /** Paints a sheet that is lifted or on its way. */
  private moving(now: ReturnType<Sheets["step"]>) {
    const context = this.upper;
    const { view, ratio, scene } = this;
    const k = view.scale * ratio;
    const enter = (piece: Boxed) =>
      this.enter(context, piece, k, view.x * k, view.y * k);
    const { lifting } = this.sheets;
    const pad = scene.get(lifting?.id);
    context.save();
    if (lifting && pad?.type === "pad") {
      enter(pad);
      paintSheet(context, pad, lifting, () =>
        this.words(context, pad, scene.geometry(pad.id)),
      );
    }
    const { flight } = now;
    const note = scene.get(flight?.id);
    if (flight && note?.type === "note") {
      const { x, y } = note;
      enter({ ...note, x: x + flight.by.x, y: y + flight.by.y });
      const [cx, cy] = [note.width / 2, note.height / 2];
      context.translate(cx, cy);
      context.rotate((flight.tilt * Math.PI) / 180);
      context.scale(flight.grow, flight.grow);
      context.translate(-cx, -cy);
      paintSheet(context, note, flight.lift, () =>
        this.words(context, note, scene.geometry(note.id)),
      );
    }
    context.restore();
  }
  /** Lays the canvas so that a piece starts at zero and stands straight. */
  private enter(
    context: CanvasRenderingContext2D,
    { x, y, width, height, angle }: Boxed,
    k: number,
    px: number,
    py: number,
  ) {
    const [cx, cy] = [width / 2, height / 2];
    if (angle) {
      const radians = (angle * Math.PI) / 180;
      const [cos, sin] = [Math.cos(radians) * k, Math.sin(radians) * k];
      context.setTransform(
        cos,
        sin,
        -sin,
        cos,
        (x + cx) * k - px - cx * cos + cy * sin,
        (y + cy) * k - py - cx * sin - cy * cos,
      );
    } else context.setTransform(k, 0, 0, k, x * k - px, y * k - py);
  }
  private words(
    context: CanvasRenderingContext2D,
    piece: Lettered,
    geometry: Geometry,
  ) {
    if (!geometry.text.length) return;
    const { align, x, middle, color } = lettersAt(piece, geometry);
    this.write(context, geometry, x, middle, color, align, false, piece);
  }
  private outline(
    context: CanvasRenderingContext2D,
    piece: { color: string; stroke: number; dash?: "dashed" | "dotted" },
    geometry: Geometry,
  ) {
    context.strokeStyle = piece.color;
    context.lineWidth = piece.stroke;
    if (piece.dash)
      context.setLineDash(dashes[piece.dash].map((x) => x * piece.stroke));
    context.stroke((geometry.path ??= new Path2D(geometry.d)));
    if (piece.dash) context.setLineDash([]);
  }
  private write(
    context: CanvasRenderingContext2D,
    { text, size }: Geometry,
    x: number,
    middle: number,
    color: string,
    align: Align = "center",
    halo = false,
    face: Face = {},
  ) {
    // Nobody can read it that small.
    if (!text.length || size * this.shown.k < 3) return;
    context.font = faceOf(face, size);
    context.textAlign = align;
    context.fillStyle = color;
    const step = size * lineHeight;
    const top = middle - (text.length * step) / 2 + step * 0.77;
    text.forEach((line, i) => {
      if (halo) {
        context.strokeStyle = "white";
        context.lineWidth = 6;
        context.strokeText(line, x, top + i * step);
      }
      context.fillText(line, x, top + i * step);
    });
  }
  /** Starts a line that grows with the pointer. */
  begin(pen: Pen, point: Point) {
    this.pen = { ...pen, points: [point], done: 0 };
    this.refresh();
  }
  extend(points: Point[]) {
    if (!this.pen) return;
    for (const point of points) this.pen.points.push(point);
    this.refresh();
  }
  /** Removes the growing line in the frame that shows the finished one. */
  end() {
    this.pen = undefined;
    this.refresh();
  }
  /** Adds only the new part of the line, whatever its length. */
  private trace() {
    const context = this.upper;
    const pen = this.pen!;
    const { points } = pen;
    // A line that lets others shine through would show its joints.
    const from = pen.soft ? 0 : pen.done;
    if (!from) this.wipe();
    const k = this.view.scale * this.ratio;
    context.setTransform(k, 0, 0, k, -this.view.x * k, -this.view.y * k);
    context.lineCap = context.lineJoin = "round";
    context.strokeStyle = pen.color;
    context.lineWidth = pen.stroke;
    context.globalAlpha = pen.soft ? 0.4 : 1;
    const middle = (i: number) => ({
      x: (points[i - 1].x + points[i].x) / 2,
      y: (points[i - 1].y + points[i].y) / 2,
    });
    const start = from ? middle(from) : points[0];
    context.beginPath();
    context.moveTo(start.x, start.y);
    for (let i = from + 1; i < points.length; i++) {
      const { x, y } = middle(i);
      context.quadraticCurveTo(points[i - 1].x, points[i - 1].y, x, y);
    }
    if (points.length === 1) context.lineTo(start.x, start.y);
    context.stroke();
    context.globalAlpha = 1;
    pen.done = points.length - 1;
  }
  private wipe() {
    this.upper.setTransform(1, 0, 0, 1, 0, 0);
    const { width, height } = this.upper.canvas;
    this.upper.clearRect(0, 0, width, height);
  }
  private decorate() {
    if (this.pen) return this.trace();
    this.wipe();
    const context = this.upper;
    const { view, ratio } = this;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const over = this.overlay();
    if (over.boundary) this.boundary(over.boundary);
    const now = this.sheets.step();
    if (now.flight || this.sheets.lifting) this.moving(now);
    if (now.busy) this.refresh();
    const trail = (points: Point[]) => {
      context.beginPath();
      for (const point of points) {
        const { x, y } = view.toScreen(point);
        context.lineTo(x, y);
      }
      context.closePath();
      context.stroke();
    };
    context.strokeStyle = accent;
    context.lineWidth = 1.5;
    if (over.hover) {
      const { hover } = over;
      if (hover.type === "link") {
        const k = view.scale * ratio;
        context.save();
        context.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
        context.lineWidth = hover.stroke + 5 / view.scale;
        context.globalAlpha = 0.3;
        context.stroke(new Path2D(this.scene.geometry(hover.id).d));
        context.restore();
      } else
        trail(
          cornersOf({ ...hover, x: 0, y: 0 }).map((x) => toWorld(hover, x)),
        );
    }
    const boxed = (box: Box, round = 6) => {
      const { x, y } = view.toScreen(box);
      const { scale } = view;
      context.beginPath();
      context.roundRect(x, y, box.width * scale, box.height * scale, round);
    };
    if (over.grips) {
      context.save();
      over.grips.paint(context);
      context.restore();
    }
    if (over.near) {
      boxed(over.near);
      context.stroke();
    }
    context.lineWidth = 2.5;
    for (const box of over.chosen ?? []) {
      boxed(box);
      // White beside it, because the color below may be the same.
      context.save();
      context.strokeStyle = "white";
      context.lineWidth = 5;
      context.stroke();
      context.restore();
      context.stroke();
    }
    if (over.drop) {
      const { boxes, near, line } = over.drop;
      context.fillStyle = "rgb(15 150 139 / 18%)";
      for (const box of boxes) {
        boxed(box);
        context.fill();
      }
      if (near) {
        boxed(near);
        context.stroke();
      }
      if (line) {
        context.lineWidth = 4;
        trail(line);
      }
    }
    context.lineWidth = 1;
    for (const outline of over.outlines) trail(outline);
    context.lineWidth = 1.5;
    if (over.frame) trail(over.frame);
    if (over.marquee) {
      const { x, y } = view.toScreen(over.marquee);
      const width = over.marquee.width * view.scale;
      const height = over.marquee.height * view.scale;
      context.fillStyle = "rgb(15 150 139 / 10%)";
      context.fillRect(x, y, width, height);
      context.strokeRect(x, y, width, height);
    }
    context.strokeStyle = "#d6336c";
    context.lineWidth = 1;
    for (const { from, to } of over.guides) {
      context.beginPath();
      for (const [x, y] of [from, to]) {
        const point = view.toScreen({ x, y });
        context.lineTo(Math.round(point.x) + 0.5, Math.round(point.y) + 0.5);
      }
      context.stroke();
    }
    context.strokeStyle = accent;
    context.lineWidth = 1.5;
    for (const { kind, point } of over.handles) {
      const { x, y } = view.toScreen(point);
      context.fillStyle = kind === "link" ? accent : "white";
      context.beginPath();
      if (kind === "resize") context.roundRect(x - 5, y - 5, 10, 10, 2.5);
      else context.arc(x, y, kind === "link" ? 5 : 6, 0, 7);
      context.fill();
      context.stroke();
    }
  }
  /** Fades what lies outside of the format, because it will be cut off. */
  private boundary({ free, width, height, ...from }: Box & { free?: number }) {
    const context = this.upper;
    const { x, y } = this.view.toScreen(from);
    const { scale } = this.view;
    const [w, h] = [width * scale, height * scale];
    context.fillStyle = "rgb(226 233 230 / 72%)";
    context.beginPath();
    context.rect(0, 0, this.view.width, this.view.height);
    context.rect(x, y, w, h);
    context.fill("evenodd");
    context.strokeStyle = "#6b7f79";
    context.lineWidth = 1.5;
    context.strokeRect(x, y, w, h);
    if (!free) return;
    const by = Math.min(w, h) * free;
    context.strokeStyle = "#a3b5af";
    context.lineWidth = 1;
    context.setLineDash([5, 5]);
    context.strokeRect(x + by, y + by, w - by * 2, h - by * 2);
    context.setLineDash([]);
  }
}
