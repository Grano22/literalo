import { fontRules, loadFont } from "./fonts";
import { loadImage } from "./images";
import { elementOf, markupOf, styles, type Ui } from "./ui";

/** HTML in canvas, which only new browsers have. */
type Drawable = HTMLCanvasElement & { requestPaint?(): void };
type Drawer = CanvasRenderingContext2D & {
  drawElementImage?(
    element: Element,
    x: number,
    y: number,
    width: number,
    height: number,
  ): unknown;
};
type Entry = { key?: string; bitmap?: HTMLCanvasElement; busy: boolean };
type Job = { ui: Ui; scale: number; done: (bitmap: HTMLCanvasElement) => void };
/** The longest side of a painted copy, and all of them together, in pixels. */
const longest = 2400;
const most = 40_000_000;

const canvasFor = ({ width, height }: Ui, scale: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  return canvas;
};
/** The styles of components in a saved picture, which has no other fonts. */
export const uiStyles = async () =>
  (await fontRules([
    { font: "Inter", text: "ą" },
    { font: "Inter", bold: true, text: "ą" },
  ])) + styles;
/** Whether the browser itself can draw HTML into a canvas. */
const drawsHtml = () =>
  "content" in HTMLCanvasElement.prototype &&
  "drawElementImage" in CanvasRenderingContext2D.prototype;

/**
 * Turns HTML components into pictures for the board. While a new picture is
 * made, the one before stays, so typing and resizing do not flicker.
 */
export class UiPainter {
  private entries = new Map<number, Entry>();
  private jobs = new Map<Element, Job>();
  private stage?: Drawable;
  /** Other browsers draw the same HTML through a picture. */
  private native = drawsHtml();
  private styles?: Promise<string>;
  constructor(
    private place: HTMLElement,
    private arrived: (id: number) => void,
  ) {}
  stop() {
    this.entries.clear();
    this.stage?.remove();
  }
  get(id: number, ui: Ui, scale: number) {
    const limit = longest / Math.max(ui.width, ui.height);
    const step = 2 ** Math.ceil(Math.log2(Math.max(0.25, scale)));
    const by = Math.min(step, limit);
    const { component, text, width, height, color, dark, fill } = ui;
    const own = ui.tree ? JSON.stringify([ui.tree, ui.edge]) : text;
    const look = [component, width, height, color, dark, fill];
    const key = [...look, by, own].join("|");
    const entry = this.entries.get(id) ?? { busy: false };
    // The last ones are those that were seen last.
    this.entries.delete(id);
    this.entries.set(id, entry);
    if (entry.key !== key && !entry.busy) {
      entry.busy = true;
      void this.render({ ...ui }, by)
        .catch(() => undefined)
        .then((bitmap) => {
          entry.busy = false;
          // A page in the background gets no answer, so it is asked again.
          if (bitmap) Object.assign(entry, { key, bitmap });
          this.trim();
          this.arrived(id);
        });
    }
    return entry.bitmap;
  }
  private trim() {
    let sum = 0;
    for (const [id, { bitmap, busy }] of [...this.entries].reverse()) {
      if (bitmap) sum += bitmap.width * bitmap.height;
      if (sum > most && !busy) this.entries.delete(id);
    }
  }
  private async render(ui: Ui, scale: number) {
    if (this.native) {
      await Promise.all([loadFont("Inter"), loadFont("Inter", true)]);
      const bitmap = await this.draw(ui, scale);
      if (bitmap || document.hidden) return bitmap;
      // It does not answer, so the other way is used from now on.
      this.native = false;
    }
    this.styles ??= uiStyles();
    const { width, height } = ui;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><style>${await this.styles}</style>${markupOf(ui)}</svg>`;
    const image = await loadImage(
      "data:image/svg+xml," + encodeURIComponent(svg),
    );
    const bitmap = canvasFor(ui, scale);
    bitmap
      .getContext("2d")!
      .drawImage(image, 0, 0, bitmap.width, bitmap.height);
    return bitmap;
  }
  /** Lets the browser lay out the elements inside a canvas and draw them. */
  private draw(ui: Ui, scale: number) {
    const stage = (this.stage ??= this.open());
    const host = elementOf(ui);
    host.setAttribute("drawable", "");
    host.style.position = "absolute";
    stage.append(host);
    return new Promise<HTMLCanvasElement | undefined>((resolve) => {
      const end = (bitmap?: HTMLCanvasElement) => {
        clearTimeout(timer);
        this.jobs.delete(host);
        host.remove();
        resolve(bitmap);
      };
      const timer = setTimeout(end, 1000);
      this.jobs.set(host, { ui, scale, done: end });
      stage.requestPaint?.();
    });
  }
  private open() {
    const stage: Drawable = document.createElement("canvas");
    stage.className = "ui-stage";
    stage.setAttribute("content", "drawable");
    stage.setAttribute("aria-hidden", "true");
    stage.addEventListener("paint", () => this.paint(stage));
    this.place.append(stage);
    return stage;
  }
  private paint(stage: HTMLCanvasElement) {
    const context = stage.getContext("2d") as Drawer;
    for (const [host, { ui, scale, done }] of [...this.jobs]) {
      const bitmap = canvasFor(ui, scale);
      const { width, height } = bitmap;
      if (stage.width < width) stage.width = width;
      if (stage.height < height) stage.height = height;
      context.clearRect(0, 0, stage.width, stage.height);
      try {
        context.drawElementImage!(host, 0, 0, width, height);
      } catch {
        // It came after this frame was laid out, so the next one has it.
        continue;
      }
      bitmap
        .getContext("2d")!
        .drawImage(stage, 0, 0, width, height, 0, 0, width, height);
      done(bitmap);
    }
  }
}
