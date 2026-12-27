import {
  AnnotationType,
  TextLayer,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from "pdfjs-dist";
import type { Match, Part } from "./find";
import { unit } from "./open";

type Size = { width: number; height: number };
type Page = {
  box: HTMLElement;
  /** Without a turn, at 100 %. */
  size: Size;
  /** What is drawn now, to stop or remove it. */
  drawn?: { stop(): void; dense: number; scale: number };
  /** The elements that hold the words, once they are there. */
  words?: HTMLElement[];
  sharp?: { stop(): void };
};
/** One page after another, two beside each other, or the first one alone. */
export type Layout = "one" | "two" | "cover";
/** Where a link or an entry of the contents leads. */
export type Target = { page: number; x?: number; y?: number };
type Names = {
  page: (page: number) => string;
  leads: (page: number) => string;
};
const gap = 12;
/** More pixels than this are not worth their memory. */
const mostPixels = 16_000_000;
export const [least, most] = [0.1, 8];
const highlights = ["pdf-found", "pdf-now"] as const;

/** Draws the pages of a PDF that are in view, and forgets the others. */
export class Pages {
  private pages: Page[] = [];
  private rows: number[][] = [];
  private scale = 1;
  private turn = 0;
  private layout: Layout = "one";
  private seen: IntersectionObserver;
  private later?: ReturnType<typeof setTimeout>;
  private stopped = false;
  /** The page that was asked for, as two of them can be beside each other. */
  private asked = 1;
  private found: Match[][] = [];
  private now?: { page: number; match: Match };
  /** Set until the words of a page are there. */
  private wanted?: number;
  private layers?: Awaited<
    ReturnType<PDFDocumentProxy["getOptionalContentConfig"]>
  >;
  /** A link inside of the document was used. */
  followed = (_target: Target) => {};
  constructor(
    private place: HTMLElement,
    private pdf: PDFDocumentProxy,
    first: PDFPageProxy,
    private names: Names,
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
    // Pages get the size of the first one until theirs is known.
    const { width, height } = first.getViewport({ scale: unit });
    for (let n = 1; n <= pdf.numPages; n++) {
      const box = document.createElement("div");
      box.className = "pdf-page";
      box.role = "region";
      box.ariaLabel = names.page(n);
      this.pages.push({ box, size: { width, height } });
    }
    this.arrange("one");
    void this.learn();
  }
  /** Reads the sizes of all pages, so that each is at its place. */
  private async learn() {
    const sizes: Size[] = [];
    for (let n = 1; n <= this.pages.length; n++) {
      const page = await this.pdf.getPage(n).catch(() => undefined);
      if (this.stopped) return;
      const { width, height } =
        page?.getViewport({ scale: unit }) ?? this.pages[n - 1].size;
      sizes.push({ width, height });
    }
    const known = this.pages.every(
      ({ size }, i) =>
        size.width === sizes[i].width && size.height === sizes[i].height,
    );
    if (known) return;
    this.stay(() =>
      this.pages.forEach((page, i) => {
        page.size = sizes[i];
        this.measure(page);
      }),
    );
  }
  /** Changes the pages, while what is seen stays where it is. */
  private stay(run: () => void, at?: { x: number; y: number }) {
    const { place } = this;
    const point = at ?? { x: place.clientWidth / 2, y: 0 };
    const { box } = this.pages[this.current() - 1];
    const part = (from: number, start: number, size: number) =>
      (from - start) / (size || 1);
    const down = part(
      place.scrollTop + point.y,
      box.offsetTop,
      box.offsetHeight,
    );
    const across = part(
      place.scrollLeft + point.x,
      box.offsetLeft,
      box.offsetWidth,
    );
    run();
    place.scrollTop = box.offsetTop + down * box.offsetHeight - point.y;
    place.scrollLeft = box.offsetLeft + across * box.offsetWidth - point.x;
  }

  // How the pages lie
  arrange(layout: Layout) {
    this.layout = layout;
    const page = this.rows.length ? this.current() : 1;
    const all = this.pages.map((_, i) => i);
    this.rows = [];
    if (layout === "cover") this.rows.push(all.splice(0, 1));
    const wide = layout === "one" ? 1 : 2;
    while (all.length) this.rows.push(all.splice(0, wide));
    this.place.replaceChildren(
      ...this.rows.map((row) => {
        const line = document.createElement("div");
        line.className = "pdf-row";
        line.append(...row.map((i) => this.pages[i].box));
        return line;
      }),
    );
    // Without a size, all pages would lie at the middle of the view.
    this.pages.forEach((x) => this.measure(x));
    this.go(page);
  }
  rotate(by: number) {
    this.turn = (this.turn + by + 360) % 360;
    this.stay(() => this.pages.forEach((page) => this.measure(page)));
    this.refresh();
  }
  private turned({ width, height }: Size): Size {
    return this.turn % 180
      ? { width: height, height: width }
      : { width, height };
  }
  /** The scale at which a page is as wide as the view, or seen as a whole. */
  fitting(whole: boolean) {
    const row = this.rows[this.rowOf(this.current())];
    const sizes = row.map((i) => this.turned(this.pages[i].size));
    const wide = this.place.clientWidth - (row.length + 1) * gap;
    const high = this.place.clientHeight - 2 * gap;
    const across = wide / sizes.reduce((sum, { width }) => sum + width, 0);
    const down = high / Math.max(...sizes.map(({ height }) => height));
    return Math.max(least, Math.min(3, across, whole ? down : 3));
  }
  /** Pages are stretched at once, and drawn again after a pause. */
  zoom(scale: number, at?: { x: number; y: number }) {
    this.stay(() => {
      this.scale = scale;
      this.pages.forEach((page) => this.measure(page));
    }, at);
    this.refresh(this.pages.some((page) => page.drawn) ? 120 : 0);
  }
  private refresh(wait = 0) {
    clearTimeout(this.later);
    this.place.style.setProperty(
      "--total-scale-factor",
      String(unit * this.scale),
    );
    this.pages.forEach((page) => this.blunt(page));
    this.later = setTimeout(() => {
      for (const { box } of this.pages) {
        // Watching again reports the pages that are in view.
        this.seen.unobserve(box);
        this.seen.observe(box);
      }
      this.sharpen();
    }, wait);
  }
  private measure({ box, size }: Page) {
    const { width, height } = this.turned(size);
    box.style.width = width * this.scale + "px";
    box.style.height = height * this.scale + "px";
  }

  // Where the reader is
  private rowOf(page: number) {
    return this.rows.findIndex((row) => row.includes(page - 1));
  }
  /** The page at the middle of the view. */
  current() {
    const { scrollTop, clientHeight, scrollHeight } = this.place;
    const middle = scrollTop + clientHeight / 2;
    let low = 0;
    let high = this.rows.length - 1;
    while (low < high) {
      const at = (low + high + 1) >> 1;
      if (this.pages[this.rows[at][0]].box.offsetTop <= middle) low = at;
      else high = at - 1;
    }
    // At the end, a short page never gets to the middle.
    const end = scrollTop + clientHeight >= scrollHeight - 2;
    const asked = this.rowOf(this.asked);
    const seen = end && asked > low && scrollTop > 0;
    return seen || asked === low ? this.asked : this.rows[low][0] + 1;
  }
  go(page: number) {
    this.asked = page;
    const { box } = this.pages[page - 1];
    this.place.scrollTop = box.offsetTop - gap;
  }
  /** The next page, or the next two when they are beside each other. */
  beside(page: number, by: 1 | -1) {
    const row = this.rows[this.rowOf(page) + by];
    return row ? row[0] + 1 : undefined;
  }
  get spot() {
    return { top: this.place.scrollTop, page: this.current() };
  }
  back({ top, page }: { top: number; page: number }) {
    this.asked = page;
    this.place.scrollTop = top;
  }
  /** Goes to a place on a page, which is given like the PDF counts. */
  async show({ page, x, y }: Target) {
    this.go(page);
    if (y === undefined) return;
    const sheet = await this.pdf.getPage(page);
    if (this.stopped) return;
    const view = this.viewport(sheet);
    const [left, top] = view.convertToViewportPoint(x ?? 0, y);
    const { box } = this.pages[page - 1];
    this.place.scrollTop = box.offsetTop + Math.max(0, top) - gap;
    if (box.offsetWidth > this.place.clientWidth)
      this.place.scrollLeft = box.offsetLeft + left - gap;
  }
  /** What a destination in the document stands for. */
  async targetOf(dest: unknown): Promise<Target | undefined> {
    try {
      const known =
        typeof dest === "string" ? await this.pdf.getDestination(dest) : dest;
      if (!Array.isArray(known)) return;
      const [ref, kind, ...at] = known;
      const page =
        typeof ref === "number" ? ref : await this.pdf.getPageIndex(ref);
      if (!(page >= 0 && page < this.pages.length)) return;
      const number = (x: unknown) => (typeof x === "number" ? x : undefined);
      const [x, y] =
        { XYZ: [at[0], at[1]], FitR: [at[0], at[3]] }[kind?.name as string] ??
        (/^FitB?H$/.test(kind?.name) ? [undefined, at[0]] : []);
      return { page: page + 1, x: number(x), y: number(y) };
    } catch {
      return;
    }
  }

  // Search
  mark(found: Match[][], now?: { page: number; match: Match }) {
    this.found = found;
    this.now = now;
    this.paint();
    if (!now) return;
    this.wanted = now.page;
    if (this.pages[now.page - 1].words) this.reveal();
    else this.go(now.page);
  }
  private rangeOf(words: HTMLElement[], { from, to }: Match) {
    const [start, end] = [from, to].map(({ part }) => words[part]?.firstChild);
    if (!start || !end) return;
    const range = new Range();
    const limit = (node: Node, at: number) =>
      Math.min(at, node.textContent!.length);
    range.setStart(start, limit(start, from.at));
    range.setEnd(end, limit(end, to.at));
    return range;
  }
  /** Marks what was found on the pages that are drawn. */
  private paint() {
    if (!("highlights" in CSS)) return;
    const ranges: Range[] = [];
    let now: Range | undefined;
    this.pages.forEach(({ words }, i) => {
      for (const match of (words && this.found[i]) ?? []) {
        const range = this.rangeOf(words!, match);
        if (!range) continue;
        if (match === this.now?.match) now = range;
        else ranges.push(range);
      }
    });
    CSS.highlights.set(highlights[0], new Highlight(...ranges));
    CSS.highlights.set(highlights[1], new Highlight(...(now ? [now] : [])));
  }
  /** Brings the result into view, unless it is there already. */
  private reveal() {
    const { now, place } = this;
    this.wanted = undefined;
    const words = now && this.pages[now.page - 1].words;
    const at = words && this.rangeOf(words, now.match)?.getBoundingClientRect();
    if (!at) return;
    this.asked = now.page;
    const view = place.getBoundingClientRect();
    if (at.top < view.top + 20 || at.bottom > view.bottom - 20)
      place.scrollTop += at.top - view.top - place.clientHeight / 3;
    if (at.left < view.left + 10 || at.right > view.right - 10)
      place.scrollLeft += at.left - view.left - place.clientWidth / 3;
  }

  // Drawing
  /** Layers of the document that a person turned on or off. */
  set shown(layers: NonNullable<Pages["layers"]>) {
    this.layers = layers;
    this.pages.forEach(({ drawn }) => drawn && (drawn.scale = 0));
    this.refresh();
  }
  private viewport(page: PDFPageProxy) {
    const rotation = (page.rotate + this.turn) % 360;
    return page.getViewport({ scale: unit * this.scale, rotation });
  }
  private clear(i: number) {
    const page = this.pages[i];
    this.blunt(page);
    page.drawn?.stop();
    page.drawn = page.words = undefined;
    page.box.replaceChildren();
    delete page.box.dataset["drawn"];
  }
  private async draw(i: number) {
    const entry = this.pages[i];
    const { scale, turn } = this;
    // The number says for which look it was drawn.
    const look = scale + turn * 1000;
    if (entry.drawn?.scale === look) return;
    const before = entry.drawn;
    let stop = () => {};
    let active = true;
    const drawn = (entry.drawn = {
      scale: look,
      dense: before?.dense ?? 0,
      stop() {
        active = false;
        stop();
      },
    });
    before?.stop();
    try {
      const page = await this.pdf.getPage(i + 1);
      if (!active) return;
      const viewport = this.viewport(page);
      drawn.dense = Math.min(
        devicePixelRatio || 1,
        Math.sqrt(mostPixels / (viewport.width * viewport.height)),
      );
      const canvas = this.canvas(viewport, drawn.dense);
      const drawing = page.render({
        ...{ canvas, viewport, ...this.look },
        transform: [drawn.dense, 0, 0, drawn.dense, 0, 0],
      });
      const holder = document.createElement("div");
      holder.className = "pdf-text";
      const text = new TextLayer({
        textContentSource: page.streamTextContent(textLike),
        ...{ container: holder, viewport },
      });
      stop = () => {
        drawing.cancel();
        text.cancel();
      };
      const old = entry.box.querySelector("canvas");
      // The old picture stays until the new one is there.
      if (!old) entry.box.replaceChildren(canvas);
      const links = this.links(page);
      await Promise.all([drawing.promise, text.render()]);
      const end = document.createElement("div");
      end.className = "pdf-end";
      holder.append(end);
      const anchors = await links;
      if (!active) return;
      entry.box.replaceChildren(canvas, holder, ...anchors);
      entry.words = text.textDivs;
      entry.box.dataset["drawn"] = "";
      this.paint();
      if (this.wanted === i + 1) this.reveal();
      this.sharpen();
      page.cleanup();
    } catch (error) {
      // A page that left the view was stopped on purpose.
      if (active) console.warn("A page of the PDF could not be drawn", error);
    }
  }
  private get look() {
    const { layers } = this;
    return layers
      ? { optionalContentConfigPromise: Promise.resolve(layers) }
      : {};
  }
  private canvas({ width, height }: Size, dense: number) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(width * dense));
    canvas.height = Math.max(1, Math.floor(height * dense));
    // The text above it says the same.
    canvas.ariaHidden = "true";
    return canvas;
  }
  /** Only the web, mail, and places in this document. */
  private async links(page: PDFPageProxy) {
    const all = await page.getAnnotations().catch(() => []);
    const viewport = this.viewport(page);
    const links: HTMLElement[] = [];
    for (const { annotationType, rect, url, dest } of all) {
      if (annotationType !== AnnotationType.LINK || !rect) continue;
      const link = document.createElement("a");
      const web = typeof url === "string" && /^(https?:|mailto:)/i.test(url);
      if (web) {
        link.href = link.title = link.ariaLabel = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      } else if (dest) {
        const target = await this.targetOf(dest);
        if (!target) continue;
        link.href = "#";
        link.title = link.ariaLabel = this.names.leads(target.page);
        link.addEventListener("click", (event) => {
          event.preventDefault();
          this.followed(target);
        });
      } else continue;
      const [a, b] = viewport.convertToViewportPoint(rect[0], rect[1]);
      const [c, d] = viewport.convertToViewportPoint(rect[2], rect[3]);
      // Parts of the page stay right while it is stretched.
      const part = (x: number, of: number) => (x / of) * 100 + "%";
      link.className = "pdf-link";
      link.style.left = part(Math.min(a, c), viewport.width);
      link.style.top = part(Math.min(b, d), viewport.height);
      link.style.width = part(Math.abs(a - c), viewport.width);
      link.style.height = part(Math.abs(b - d), viewport.height);
      links.push(link);
    }
    return links;
  }
  private blunt(page: Page) {
    page.sharp?.stop();
    page.sharp = undefined;
  }
  /** Draws what is seen of very large pages once more, with all its pixels. */
  sharpen() {
    const ratio = devicePixelRatio || 1;
    const { place } = this;
    const view = place.getBoundingClientRect();
    this.pages.forEach((page, i) => {
      const { drawn, box } = page;
      if (!drawn?.dense || drawn.dense >= ratio * 0.99) return;
      const at = box.getBoundingClientRect();
      const left = Math.max(0, view.left - at.left);
      const top = Math.max(0, view.top - at.top);
      const width = Math.min(at.width, view.right - at.left) - left;
      const height = Math.min(at.height, view.bottom - at.top) - top;
      this.blunt(page);
      if (width > 0 && height > 0)
        void this.detail(page, i, { left, top, width, height }, ratio);
    });
  }
  private async detail(
    entry: Page,
    i: number,
    { left, top, ...size }: Size & { left: number; top: number },
    ratio: number,
  ) {
    let active = true;
    let cancel = () => {};
    const canvas = this.canvas(size, ratio);
    canvas.className = "pdf-detail";
    entry.sharp = {
      stop() {
        active = false;
        cancel();
        canvas.remove();
      },
    };
    try {
      const page = await this.pdf.getPage(i + 1);
      if (!active) return;
      const drawing = page.render({
        ...{ canvas, viewport: this.viewport(page), ...this.look },
        transform: [ratio, 0, 0, ratio, -left * ratio, -top * ratio],
      });
      cancel = () => drawing.cancel();
      await drawing.promise;
      if (!active) return;
      const { style } = canvas;
      style.left = left + "px";
      style.top = top + "px";
      style.width = size.width + "px";
      style.height = size.height + "px";
      entry.box.querySelector("canvas")?.after(canvas);
    } catch (error) {
      if (active) console.warn("A page of the PDF stays blurred", error);
    }
  }
  /** Keeps a selection from jumping when the pointer leaves the words. */
  selecting(on: boolean) {
    this.place.classList.toggle("selecting", on);
    if (on) return;
    for (const { box } of this.pages) {
      const holder = box.querySelector(".pdf-text");
      const end = holder?.querySelector(".pdf-end");
      if (end && holder!.lastChild !== end) holder!.append(end);
    }
  }
  /** Puts the area that catches the pointer behind the last chosen word. */
  selected() {
    const chosen = getSelection();
    if (!chosen?.rangeCount || !this.place.matches(".selecting")) return;
    const { focusNode } = chosen;
    const word =
      focusNode instanceof Text ? focusNode.parentElement : undefined;
    const end = word?.closest(".pdf-text")?.querySelector(".pdf-end");
    if (!word || !end) return;
    const back =
      chosen.anchorNode !== focusNode &&
      !!(
        chosen.anchorNode!.compareDocumentPosition(focusNode!) &
        Node.DOCUMENT_POSITION_PRECEDING
      );
    if (back) word.before(end);
    else word.after(end);
  }
  destroy() {
    this.stopped = true;
    clearTimeout(this.later);
    this.seen.disconnect();
    this.pages.forEach((_, i) => this.clear(i));
    this.place.replaceChildren();
    if ("highlights" in CSS)
      highlights.forEach((x) => CSS.highlights.delete(x));
  }
}
/** The search and the page must cut the text into the same parts. */
const textLike = { disableNormalization: true };
/** The text of a page, as the search needs it. */
export async function textOf(pdf: PDFDocumentProxy, page: number) {
  const { items } = await (await pdf.getPage(page)).getTextContent(textLike);
  return items.flatMap((x): Part[] =>
    "str" in x ? [{ str: x.str, hasEOL: x.hasEOL }] : [],
  );
}
