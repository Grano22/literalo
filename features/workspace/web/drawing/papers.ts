import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Of } from "./pieces";
import type { Opened } from "../documents/open";

type Doc = { opened: Promise<Opened>; busy: number };
type Sheet = {
  /** By the longer side in pixels, which is a power of two. */
  sizes: Map<number, HTMLCanvasElement>;
  failed?: boolean;
};
type Job = { asset: string; page: number; step: number };
const largest = 4096;
/** Together the kept pages take up to 200 MB. */
const mostPixels = 50_000_000;
const mostOpen = 6;
const atOnce = 2;
const pageKey = (asset: string, page: number) => asset + "-" + page;
/** What the picture of an object is called, such as in a saved file. */
export const keyOf = (piece: Of<"image"> | Of<"pdf">) =>
  piece.type === "pdf" ? pageKey(piece.asset, piece.page) : piece.asset;
/** The line around a page, which would be lost on a white board. */
export const paperEdge = "#bccdc7";
/** A lock in place of a page that needs a password. */
export function paintLock(
  context: CanvasRenderingContext2D,
  { width, height }: { width: number; height: number },
) {
  const by = Math.min(width, height) / 4 / 24;
  context.save();
  context.fillStyle = "#eef3f1";
  context.fillRect(0, 0, width, height);
  context.translate(width / 2 - 12 * by, height / 2 - 12 * by);
  context.scale(by, by);
  context.strokeStyle = "#5c7169";
  context.lineWidth = 1.8;
  context.lineJoin = "round";
  context.stroke(new Path2D("M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4"));
  context.restore();
}
/** The same as a picture for a saved file. */
export function lockedPage({ width, height }: Of<"pdf">) {
  const canvas = document.createElement("canvas");
  const by = 400 / Math.max(width, height);
  canvas.width = Math.max(1, Math.round(width * by));
  canvas.height = Math.max(1, Math.round(height * by));
  paintLock(canvas.getContext("2d")!, canvas);
  return canvas;
}

/**
 * Pages of PDF files for the canvas, about as large as they are needed. While
 * a sharper one is drawn, the one before is shown.
 */
export class Papers {
  private docs = new Map<string, Doc>();
  private sheets = new Map<string, Sheet>();
  /** What was asked for last is drawn first, because it is in view. */
  private waiting = new Map<string, Job>();
  private drawing = new Set<string>();
  private pixels = 0;
  private stopped = false;
  /** This document stays open, because somebody reads it. */
  held?: string;
  /** These need a password that nobody entered yet. */
  readonly sealed = new Set<string>();
  /** A document turned out to be locked, or was unlocked. */
  sealing: (asset: string) => void = () => {};
  /** Where the file of an asset is, if it is still there. */
  addressOf: (asset: string) => string | undefined = () => undefined;
  /** Without a page, all pages of the document changed. */
  constructor(private arrived: (asset: string, page?: number) => void) {}
  stop() {
    this.stopped = true;
    this.waiting.clear();
    this.sheets.clear();
    for (const { opened } of this.docs.values())
      opened.then(({ close }) => close()).catch(() => {});
    this.docs.clear();
  }
  /** Reads a document, and closes the one that was not used for longest. */
  private use(asset: string) {
    let doc = this.docs.get(asset);
    this.docs.delete(asset);
    if (!doc) {
      const address = this.addressOf(asset);
      const opened = address
        ? import("../documents/open").then(({ loadPdf, isLocked }) =>
            loadPdf(address).catch((error) => {
              if (isLocked(error)) this.seal(asset);
              throw error;
            }),
          )
        : Promise.reject(Error("The PDF is gone"));
      doc = { opened, busy: 0 };
      // The next one who asks tries it again.
      opened.catch(() => {
        if (this.docs.get(asset)?.opened === opened) this.docs.delete(asset);
      });
    }
    this.docs.set(asset, doc);
    for (const [other, { opened, busy }] of this.docs) {
      if (this.docs.size <= mostOpen) break;
      if (busy || other === asset || other === this.held) continue;
      this.docs.delete(other);
      opened.then(({ close }) => close()).catch(() => {});
    }
    return doc;
  }
  private seal(asset: string) {
    if (this.stopped || this.sealed.has(asset)) return;
    this.sealed.add(asset);
    this.sealing(asset);
  }
  /** Returns false when the password is wrong. */
  async unlock(asset: string, password: string) {
    const address = this.addressOf(asset);
    if (!address) throw Error("The PDF is gone");
    const { loadPdf, isLocked } = await import("../documents/open");
    try {
      const opened = await loadPdf(address, { password });
      if (this.stopped) return opened.close();
      this.docs.set(asset, { opened: Promise.resolve(opened), busy: 0 });
    } catch (error) {
      if (isLocked(error)) return false;
      throw error;
    }
    this.sealed.delete(asset);
    // What was tried before failed for want of the password.
    for (const [key, { failed }] of this.sheets)
      if (failed && key.startsWith(asset + "-")) this.sheets.delete(key);
    this.sealing(asset);
    this.arrived(asset);
    return true;
  }
  /** Nobody may see its pages without the password, also in a saved file. */
  async isProtected(asset: string) {
    try {
      return (await this.use(asset).opened).password !== undefined;
    } catch (error) {
      if (this.sealed.has(asset)) return true;
      throw error;
    }
  }
  async open(asset: string): Promise<PDFDocumentProxy> {
    return (await this.use(asset).opened).pdf;
  }
  /** Keeps the document open until the work on it is done. */
  async read<T>(asset: string, run: (pdf: PDFDocumentProxy) => Promise<T>) {
    const doc = this.use(asset);
    doc.busy++;
    try {
      return await run((await doc.opened).pdf);
    } finally {
      doc.busy--;
    }
  }
  /** How large some pages are, in units of the board. */
  sizesOf(asset: string, pages: number[]) {
    return this.read(asset, (pdf) =>
      Promise.all(
        pages.map(async (page) => {
          const { width, height } = (await pdf.getPage(page)).getViewport({
            scale: 96 / 72,
          });
          return { page, width, height };
        }),
      ),
    );
  }
  failed(asset: string, page: number) {
    return !!this.sheets.get(pageKey(asset, page))?.failed;
  }
  /**
   * The page, or nothing while the first picture of it is drawn. The size is
   * the longer side in pixels of the screen.
   */
  get(asset: string, page: number, size: number) {
    const key = pageKey(asset, page);
    const step = Math.min(
      largest,
      2 ** Math.ceil(Math.log2(Math.max(64, size))),
    );
    const sheet: Sheet = this.sheets.get(key) ?? { sizes: new Map() };
    this.sheets.delete(key);
    this.sheets.set(key, sheet);
    const { sizes, failed } = sheet;
    const exact = sizes.get(step);
    if (exact) return exact;
    const known = [...sizes.keys()].sort((a, b) => a - b);
    const larger = known.find((x) => x > step);
    if (larger) {
      const from = sizes.get(larger)!;
      const by = step / larger;
      const copy = document.createElement("canvas");
      copy.width = Math.max(1, Math.round(from.width * by));
      copy.height = Math.max(1, Math.round(from.height * by));
      const context = copy.getContext("2d")!;
      context.imageSmoothingQuality = "high";
      context.drawImage(from, 0, 0, copy.width, copy.height);
      this.keep(key, step, copy);
      return copy;
    }
    if (!failed && !this.drawing.has(key + ":" + step)) {
      this.waiting.delete(key);
      this.waiting.set(key, { asset, page, step });
      this.next();
    }
    return sizes.get(known.at(-1) ?? 0);
  }
  /** A picture of a page to store. */
  paint(asset: string, page: number, size: number) {
    return this.read(asset, async (pdf) => {
      const { paintPage } = await import("../documents/paint");
      const sheet = await pdf.getPage(page);
      const canvas = await paintPage(
        sheet,
        ({ width, height }) => size / Math.max(width, height),
      ).done;
      sheet.cleanup();
      return canvas;
    });
  }
  private next() {
    while (this.drawing.size < atOnce && this.waiting.size) {
      const [key, job] = [...this.waiting].at(-1)!;
      const { asset, page, step } = job;
      const name = key + ":" + step;
      this.waiting.delete(key);
      this.drawing.add(name);
      void this.paint(asset, page, step)
        .then(
          (canvas) => {
            if (!this.stopped) this.keep(key, step, canvas);
          },
          () => {
            const sheet = this.sheets.get(key);
            if (sheet) sheet.failed = true;
          },
        )
        .finally(() => {
          this.drawing.delete(name);
          if (this.stopped) return;
          this.arrived(asset, page);
          this.next();
        });
    }
  }
  private keep(key: string, step: number, canvas: HTMLCanvasElement) {
    const sheet = this.sheets.get(key);
    if (!sheet) return;
    const drop = (sizes: Sheet["sizes"], step: number) => {
      const { width, height } = sizes.get(step)!;
      this.pixels -= width * height;
      sizes.delete(step);
    };
    const { sizes } = sheet;
    if (sizes.has(step)) drop(sizes, step);
    // Sizes from before the last zoom are of no use any more.
    if (sizes.size > 2) drop(sizes, sizes.keys().next().value!);
    sizes.set(step, canvas);
    this.pixels += canvas.width * canvas.height;
    for (const [other, { sizes }] of this.sheets) {
      if (this.pixels <= mostPixels) break;
      if (other === key) continue;
      for (const step of [...sizes.keys()]) drop(sizes, step);
      if (!this.sheets.get(other)!.failed) this.sheets.delete(other);
    }
  }
}
