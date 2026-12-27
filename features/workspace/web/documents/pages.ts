import {
  getDocument,
  PDFWorker,
  TextLayer,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from "pdfjs-dist";

type Page = {
  box: HTMLElement;
  size: { width: number; height: number };
  /** What is drawn now, to stop or remove it. */
  drawn?: { stop(): void };
};
const gap = 12;
/** More pixels than this are not worth their memory. */
const mostPixels = 16_000_000;
/** The size that a PDF calls 100 % has 72 points for each inch. */
export const unit = 96 / 72;

/** Draws the pages of a PDF that are in view, and forgets the others. */
export class Pages {
  private pages: Page[] = [];
  private scale = 1;
  private seen: IntersectionObserver;
  private constructor(
    private place: HTMLElement,
    private pdf: PDFDocumentProxy,
    private close: () => void,
    private nameOf: (page: number) => string,
  ) {
    this.seen = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          const i = this.pages.findIndex(({ box }) => box === target);
          if (isIntersecting) void this.draw(i);
          else this.clear(i);
        }
      },
      { root: place, rootMargin: "100% 0px" },
    );
  }
  static async open(
    place: HTMLElement,
    data: ArrayBuffer,
    nameOf: (page: number) => string,
    stopped: () => boolean,
  ) {
    const port = new Worker(new URL("./pdf.worker", import.meta.url), {
      type: "module",
    });
    const worker = PDFWorker.create({ port });
    const task = getDocument({
      ...{ data, worker },
      // Nothing is fetched, and forms with their scripts are not read.
      ...{ enableXfa: false, useWorkerFetch: false, useWasm: false },
    });
    const close = () => {
      void task.destroy().catch(() => {});
      worker.destroy();
      port.terminate();
    };
    try {
      const pdf = await task.promise;
      const first = await pdf.getPage(1);
      if (stopped()) return void close();
      const pages = new Pages(place, pdf, close, nameOf);
      pages.build(first);
      return pages;
    } catch (error) {
      close();
      throw error;
    }
  }
  get count() {
    return this.pdf.numPages;
  }
  /** Pages get the size of the first one until they are drawn. */
  private build(first: PDFPageProxy) {
    const { width, height } = first.getViewport({ scale: unit });
    for (let n = 1; n <= this.count; n++) {
      const box = document.createElement("div");
      box.className = "pdf-page";
      box.role = "region";
      box.ariaLabel = this.nameOf(n);
      const page = { box, size: { width, height } };
      // Without a height, all pages would lie at the middle of the view.
      this.measure(page);
      this.pages.push(page);
      this.place.append(box);
    }
  }
  /** The scale at which a page is as wide as the view. */
  fitting() {
    const { width } = this.pages[this.current() - 1].size;
    return Math.min(
      3,
      Math.max(0.1, (this.place.clientWidth - 2 * gap) / width),
    );
  }
  show(scale: number) {
    const page = this.current();
    const { box } = this.pages[page - 1];
    const before =
      (this.place.scrollTop - box.offsetTop) / (box.offsetHeight || 1);
    this.scale = scale;
    this.pages.forEach((entry, i) => {
      this.clear(i);
      this.measure(entry);
      // Watching again reports the pages that are in view.
      this.seen.unobserve(entry.box);
      this.seen.observe(entry.box);
    });
    this.place.scrollTop = box.offsetTop + before * box.offsetHeight;
  }
  private measure({ box, size }: Page) {
    box.style.width = size.width * this.scale + "px";
    box.style.height = size.height * this.scale + "px";
  }
  /** The page at the middle of the view. */
  current() {
    const middle = this.place.scrollTop + this.place.clientHeight / 2;
    let low = 0;
    let high = this.pages.length - 1;
    while (low < high) {
      const at = (low + high + 1) >> 1;
      if (this.pages[at].box.offsetTop <= middle) low = at;
      else high = at - 1;
    }
    return low + 1;
  }
  go(page: number) {
    this.place.scrollTop = this.pages[page - 1].box.offsetTop - gap;
  }
  private clear(i: number) {
    const page = this.pages[i];
    page.drawn?.stop();
    page.drawn = undefined;
    page.box.replaceChildren();
  }
  private async draw(i: number) {
    const entry = this.pages[i];
    if (entry.drawn) return;
    let stop = () => {};
    let active = true;
    entry.drawn = {
      stop() {
        active = false;
        stop();
      },
    };
    try {
      const page = await this.pdf.getPage(i + 1);
      if (!active) return;
      const { width, height } = page.getViewport({ scale: unit });
      entry.size = { width, height };
      this.measure(entry);
      const viewport = page.getViewport({ scale: unit * this.scale });
      const dense = Math.min(
        devicePixelRatio || 1,
        Math.sqrt(mostPixels / (viewport.width * viewport.height)),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * dense);
      canvas.height = Math.floor(viewport.height * dense);
      // The text above it says the same.
      canvas.ariaHidden = "true";
      const words = document.createElement("div");
      words.className = "pdf-text";
      words.style.setProperty(
        "--total-scale-factor",
        String(unit * this.scale),
      );
      const drawing = page.render({
        ...{ canvas, viewport, transform: [dense, 0, 0, dense, 0, 0] },
      });
      const text = new TextLayer({
        textContentSource: page.streamTextContent(),
        ...{ container: words, viewport },
      });
      stop = () => {
        drawing.cancel();
        text.cancel();
      };
      entry.box.replaceChildren(canvas, words);
      await Promise.all([drawing.promise, text.render()]);
      entry.box.dataset.drawn = "";
      page.cleanup();
    } catch (error) {
      // A page that left the view was stopped on purpose.
      if (active) console.warn("A page of the PDF could not be drawn", error);
    }
  }
  destroy() {
    this.seen.disconnect();
    this.pages.forEach((_, i) => this.clear(i));
    this.place.replaceChildren();
    this.close();
  }
}
