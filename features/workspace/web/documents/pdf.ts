import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Icon } from "../drawing/parts";
import { Contents, type Entry } from "./contents";
import { find, type Match, type Part, type Wanted } from "./find";
import { loadPdf } from "./open";
import { least, most, Pages, textOf, type Layout } from "./pages";
import { printPdf } from "./paint";
import { Slides } from "./slides";
import { targetOf, type Target } from "./target";
import { Thumbs } from "./thumbs";

const steps = [0.25, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
const remembered = "literalo-pdf";
type Tab = "pages" | "contents" | "layers" | "files" | "facts";
type Layers = Awaited<ReturnType<PDFDocumentProxy["getOptionalContentConfig"]>>;
type Attached = { id: string; name: string; about: string };
/** The pages that were read last, by the ID of their file. */
function lastPages(): [string, number][] {
  try {
    const known = JSON.parse(localStorage.getItem(remembered) ?? "[]");
    return Array.isArray(known) ? known : [];
  } catch {
    return [];
  }
}

/** Reads a PDF on the page. It is drawn here, and nothing in it can run. */
@Component({
  selector: "lit-pdf",
  imports: [Contents, Icon, Slides, Thumbs],
  templateUrl: "./pdf.html",
  host: {
    "(keydown)": "key($event)",
    "(document:fullscreenchange)": "filled()",
    "(document:selectionchange)": "pages?.selected()",
    "(document:pointerup)": "pages?.selecting(false)",
  },
})
export class Pdf {
  private locale = inject(LOCALE_ID);
  name = input.required<string>();
  address = input.required<string>();
  /** Under this the last page is remembered. */
  remember = input("");
  /** The page to begin with, instead of the last one. */
  start = input<number>();
  /** The page that is read now. */
  paged = output<number>();

  pdf = signal<PDFDocumentProxy | undefined>(undefined);
  count = computed(() => this.pdf()?.numPages ?? 0);
  page = signal(1);
  scale = signal(1);
  fit = signal<"wide" | "whole" | null>("wide");
  layout = signal<Layout>("one");
  turn = signal(0);
  hand = signal(false);
  full = signal(false);
  problem = signal("");
  failed = signal("");
  steps = steps;
  private place = viewChild.required<ElementRef<HTMLElement>>("place");
  private viewer = viewChild.required<ElementRef<HTMLElement>>("viewer");
  private query = viewChild<ElementRef<HTMLInputElement>>("query");
  private secret = viewChild<ElementRef<HTMLInputElement>>("secret");
  pages?: Pages;
  private size = 0;

  constructor() {
    effect((onCleanup) => {
      const address = this.address();
      const place = this.place().nativeElement;
      let stopped = false;
      let close = () => {};
      const width = new ResizeObserver(() => this.refit());
      const wheel = (event: WheelEvent) => this.wheel(event);
      place.addEventListener("wheel", wheel, { passive: false });
      onCleanup(() => {
        stopped = true;
        width.disconnect();
        place.removeEventListener("wheel", wheel);
        clearTimeout(this.waiting);
        this.unlocked = undefined;
        this.printing.set(0);
        this.pages?.destroy();
        this.pages = undefined;
        close();
      });
      untracked(() => this.reset());
      void (async () => {
        try {
          const opened = await loadPdf(address, (wrong) => this.ask(wrong));
          close = opened.close;
          if (stopped) return close();
          const { pdf } = opened;
          const first = await pdf.getPage(1);
          if (stopped) return;
          this.size = opened.size;
          this.locked.set(null);
          this.pdf.set(pdf);
          const pages = new Pages(place, pdf, first, {
            page: (n) => $localize`Page ${n}`,
            leads: (n) => $localize`Go to page ${n}`,
          });
          this.pages = pages;
          pages.followed = (target) => this.jump(target);
          this.zoomTo(pages.fitting(false));
          this.begin(pdf.numPages);
          width.observe(place);
          await this.describe(pdf, () => stopped);
        } catch (error) {
          if (stopped) return;
          console.warn("The PDF could not be shown", error);
          this.locked.set(null);
          this.problem.set(
            $localize`This PDF could not be shown. Download it to open it.`,
          );
        }
      })();
    });
    effect(() => this.query()?.nativeElement.focus());
    effect(() => this.secret()?.nativeElement.focus());
  }
  private reset() {
    this.pdf.set(undefined);
    this.page.set(1);
    this.fit.set("wide");
    this.layout.set("one");
    this.turn.set(0);
    this.panel.set(null);
    this.trail.set([]);
    this.searching.set(false);
    this.wanted.set({ text: "" });
    this.found.set([]);
    this.texts = [];
    this.presenting.set(false);
    for (const x of [this.problem, this.failed]) x.set("");
    this.locked.set(null);
  }

  // Where the reader is
  /** Begins where it was read last on this device. */
  private begin(count: number) {
    const [, last] = lastPages().find(([id]) => id === this.remember()) ?? [];
    const page = this.start() ?? last;
    if (typeof page === "number" && page > 1 && page <= count) this.go(page);
  }
  private keep(page: number) {
    const id = this.remember();
    if (!id) return;
    const others = lastPages().filter(([x]) => x !== id);
    try {
      localStorage.setItem(
        remembered,
        JSON.stringify([[id, page], ...others].slice(0, 100)),
      );
    } catch {}
  }
  labels = signal<string[] | null>(null);
  labelOf = (page: number) => this.labels()?.[page - 1] || String(page);
  go(page: number) {
    this.pages?.go(page);
    this.scrolled();
  }
  step(by: 1 | -1) {
    const next = this.pages?.beside(this.page(), by);
    if (next) this.go(next);
  }
  typed(field: HTMLInputElement) {
    const text = field.value.trim();
    const label = this.labels()?.findIndex(
      (x) => x.toLowerCase() === text.toLowerCase(),
    );
    const page = label !== undefined && label >= 0 ? label + 1 : Number(text);
    if (Number.isInteger(page) && page >= 1 && page <= this.count())
      this.go(page);
    field.value = this.labelOf(this.page());
  }
  scrolled() {
    if (!this.pages) return;
    const page = this.pages.current();
    if (page !== this.page()) {
      this.page.set(page);
      this.paged.emit(page);
      this.keep(page);
    }
    clearTimeout(this.waiting);
    this.waiting = setTimeout(() => this.pages?.sharpen(), 150);
  }
  private waiting?: ReturnType<typeof setTimeout>;
  /** Places from which links led away. */
  trail = signal<{ top: number; page: number }[]>([]);
  jump(target: Target) {
    const { spot } = this.pages!;
    this.trail.update((all) => [...all.slice(-49), spot]);
    void this.pages!.show(target).then(() => this.scrolled());
  }
  back() {
    const last = this.trail().at(-1);
    this.trail.update((all) => all.slice(0, -1));
    if (last) this.pages?.back(last);
    this.scrolled();
    this.focus();
  }
  private focus() {
    this.place().nativeElement.focus({ preventScroll: true });
  }

  // Zoom
  percent = (scale: number) => Math.round(scale * 100) + "\u00a0%";
  fitName = (fit: "wide" | "whole") =>
    (fit === "wide" ? $localize`Fit width` : $localize`Whole page`) +
    (this.fit() === fit ? " · " + this.percent(this.scale()) : "");
  private zoomTo(scale: number, at?: { x: number; y: number }) {
    const next = Math.min(most, Math.max(least, scale));
    if (!this.pages) return;
    this.scale.set(next);
    this.pages.zoom(next, at);
  }
  private refit() {
    const fit = this.fit();
    if (!fit || !this.pages) return;
    const next = this.pages.fitting(fit === "whole");
    if (Math.abs(next - this.scale()) > 0.001) this.zoomTo(next);
  }
  zoom(by: 1 | -1) {
    const now = this.scale();
    const next =
      by > 0
        ? steps.find((step) => step > now + 0.01)
        : steps.findLast((step) => step < now - 0.01);
    this.fit.set(null);
    if (next) this.zoomTo(next);
  }
  sized(value: string) {
    if (value === "wide" || value === "whole") {
      this.fit.set(value);
      this.refit();
    } else if (value) {
      this.fit.set(null);
      this.zoomTo(Number(value));
    }
  }
  private at({ clientX, clientY }: { clientX: number; clientY: number }) {
    const { left, top } = this.place().nativeElement.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top };
  }
  private wheel(event: WheelEvent) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const by = event.deltaY * (event.deltaMode === 1 ? 20 : 1);
    const part = Math.exp(-Math.max(-60, Math.min(60, by)) * 0.008);
    this.fit.set(null);
    this.zoomTo(this.scale() * part, this.at(event));
  }
  arrange(layout: Layout) {
    this.layout.set(layout);
    this.pages?.arrange(layout);
    this.refit();
    // The pages have another place in any case.
    this.pages?.zoom(this.scale());
  }
  rotate(by: number) {
    this.turn.update((turn) => (turn + by + 360) % 360);
    this.pages?.rotate(by);
    this.refit();
  }
  filled() {
    this.full.set(document.fullscreenElement === this.viewer().nativeElement);
  }
  fill() {
    if (this.full()) void document.exitFullscreen();
    else
      this.viewer()
        .nativeElement.requestFullscreen()
        .catch(() => {});
  }

  // Pointer
  private fingers = new Map<number, { clientX: number; clientY: number }>();
  private far = 0;
  pressed(event: PointerEvent) {
    const place = this.place().nativeElement;
    // The bars to scroll belong to the browser.
    if (event.offsetX > place.clientWidth && event.target === place) return;
    this.fingers.set(event.pointerId, event);
    if (event.pointerType === "touch") return void (this.far = this.spread());
    if (event.button || (event.target as Element).closest("a")) return;
    if (this.hand()) place.setPointerCapture(event.pointerId);
    else this.pages?.selecting(true);
  }
  private spread() {
    const [a, b] = [...this.fingers.values()];
    return b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
  }
  moved(event: PointerEvent) {
    const before = this.fingers.get(event.pointerId);
    if (!before) return;
    this.fingers.set(event.pointerId, event);
    const place = this.place().nativeElement;
    if (event.pointerType === "touch") {
      const far = this.spread();
      if (!far || !this.far) return;
      const [a, b] = [...this.fingers.values()];
      this.fit.set(null);
      this.zoomTo(
        this.scale() * (far / this.far),
        this.at({
          clientX: (a.clientX + b.clientX) / 2,
          clientY: (a.clientY + b.clientY) / 2,
        }),
      );
      this.far = far;
    } else if (place.hasPointerCapture(event.pointerId)) {
      place.scrollLeft -= event.clientX - before.clientX;
      place.scrollTop -= event.clientY - before.clientY;
    }
  }
  released({ pointerId }: PointerEvent) {
    this.fingers.delete(pointerId);
    this.far = this.spread();
  }

  // Search
  searching = signal(false);
  wanted = signal<Wanted>({ text: "" });
  private found = signal<Match[][]>([]);
  private at$ = signal(0);
  /** All pages were searched. */
  private done = signal(true);
  private texts: Part[][] = [];
  private run = 0;
  private list = computed(() =>
    this.found().flatMap((all, i) =>
      (all ?? []).map((match) => ({ page: i + 1, match })),
    ),
  );
  total = computed(() => this.list().length);
  sayResults = computed(() => {
    const total = this.total();
    if (!this.wanted().text.trim()) return "";
    if (total)
      return $localize`${this.at$() + 1}:place: of ${total}:count: results`;
    return this.done() ? $localize`Nothing found` : $localize`Searching…`;
  });
  search(on: boolean) {
    this.searching.set(on);
    if (on) {
      const chosen = String(getSelection() ?? "").trim();
      if (chosen && chosen.length < 100 && !chosen.includes("\n"))
        this.look({ text: chosen });
      else if (this.wanted().text) this.look({});
      this.query()?.nativeElement.select();
    } else {
      this.run++;
      this.found.set([]);
      this.pages?.mark([]);
      this.focus();
    }
  }
  look(change: Partial<Wanted>) {
    this.wanted.update((all) => ({ ...all, ...change }));
    void this.seek();
  }
  /** Goes through all pages, beginning where the reader is. */
  private async seek() {
    const run = ++this.run;
    const pdf = this.pdf();
    const wanted = this.wanted();
    const from = this.page();
    const found: Match[][] = [];
    this.found.set([]);
    this.done.set(!wanted.text.trim());
    if (!pdf || this.done()) return this.pages?.mark([]);
    let chosen = false;
    let shown = performance.now();
    for (let i = 0; i < pdf.numPages; i++) {
      const page = ((from - 1 + i) % pdf.numPages) + 1;
      const text = (this.texts[page - 1] ??= await textOf(pdf, page).catch(
        () => [],
      ));
      if (run !== this.run) return;
      found[page - 1] = find(text, wanted);
      const begins: boolean = !chosen && found[page - 1].length > 0;
      const late = performance.now() - shown > 60;
      if (!begins && !late) continue;
      // Results are shown while the other pages are still searched.
      const { match } = this.list()[this.at$()] ?? {};
      this.found.set([...found]);
      const now: Match | undefined = begins ? found[page - 1][0] : match;
      this.at$.set(
        Math.max(
          0,
          this.list().findIndex((x) => x.match === now),
        ),
      );
      if (begins) this.pages?.mark(found, this.list()[this.at$()]);
      else this.pages?.mark(found);
      chosen ||= begins;
      if (late) await new Promise((ready) => setTimeout(ready));
      if (run !== this.run) return;
      shown = performance.now();
    }
    const { match } = this.list()[this.at$()] ?? {};
    this.found.set([...found]);
    this.at$.set(
      Math.max(
        0,
        this.list().findIndex((x) => x.match === match),
      ),
    );
    this.done.set(true);
    this.pages?.mark(found, this.list()[this.at$()]);
  }
  next(by: 1 | -1) {
    const all = this.list();
    if (!all.length) return;
    this.at$.update((at) => (at + by + all.length) % all.length);
    this.pages?.mark(this.found(), all[this.at$()]);
    this.scrolled();
  }

  // Password
  locked = signal<"asked" | "wrong" | null>(null);
  private unlocked?: (password: string) => void;
  private ask(wrong: boolean) {
    this.locked.set(wrong ? "wrong" : "asked");
    return new Promise<string>((ready) => (this.unlocked = ready));
  }
  unlock(event: Event, field: HTMLInputElement) {
    event.preventDefault();
    this.unlocked?.(field.value);
    field.value = "";
  }

  // The panel
  panel = signal<Tab | null>(null);
  contents = signal<Entry[]>([]);
  layers = signal<{ id: string; name: string; visible: boolean }[]>([]);
  files = signal<Attached[]>([]);
  facts = signal<{ name: string; value: string }[]>([]);
  private config?: Layers;
  tabs = computed(() => [
    { id: "pages" as const, name: $localize`Pages` },
    ...(this.contents().length
      ? [{ id: "contents" as const, name: $localize`Contents` }]
      : []),
    ...(this.layers().length
      ? [{ id: "layers" as const, name: $localize`Layers` }]
      : []),
    ...(this.files().length
      ? [{ id: "files" as const, name: $localize`Files` }]
      : []),
    { id: "facts" as const, name: $localize`Properties` },
  ]);
  /** What the document tells about itself. A damaged part is left out. */
  private async describe(pdf: PDFDocumentProxy, stopped: () => boolean) {
    const safe = <T>(value: Promise<T>) => value.catch(() => null);
    const [outline, labels, config, attached, meta, first] = await Promise.all([
      safe(pdf.getOutline()),
      safe(pdf.getPageLabels()),
      safe(pdf.getOptionalContentConfig()),
      safe(pdf.getAttachments()),
      safe(pdf.getMetadata()),
      pdf.getPage(1),
    ]);
    if (stopped()) return;
    this.contents.set(outline ?? []);
    this.labels.set(labels);
    this.config = config ?? undefined;
    this.readLayers();
    this.files.set(
      [...(attached ?? [])].map(([id, { filename, description }]) => ({
        id,
        name: filename || id,
        about: description ?? "",
      })),
    );
    const info = (meta?.info ?? {}) as Record<string, unknown>;
    const { width, height } = first.getViewport({ scale: 1 });
    const mm = (x: number) =>
      new Intl.NumberFormat(this.locale, {
        maximumFractionDigits: 0,
      }).format((x / 72) * 25.4);
    const text = (key: string) =>
      typeof info[key] === "string" ? (info[key] as string).trim() : "";
    const size = new Intl.NumberFormat(this.locale, {
      maximumFractionDigits: 1,
    }).format(this.size / 1024 / 1024);
    this.facts.set(
      [
        [$localize`File`, this.name()],
        [$localize`Title`, text("Title")],
        [$localize`Author`, text("Author")],
        [$localize`Subject`, text("Subject")],
        [$localize`Keywords`, text("Keywords")],
        [$localize`Created`, this.day(text("CreationDate"))],
        [$localize`Changed`, this.day(text("ModDate"))],
        [$localize`Written with`, text("Creator")],
        [$localize`PDF made by`, text("Producer")],
        [$localize`PDF version`, text("PDFFormatVersion")],
        [$localize`Pages`, String(pdf.numPages)],
        [$localize`Size of the page`, `${mm(width)} × ${mm(height)} mm`],
        [$localize`Size of the file`, size + " MiB"],
      ].flatMap(([name, value]) => (value ? [{ name, value }] : [])),
    );
  }
  /** Dates look like D:20240914120000+02'00'. */
  private day(text: string) {
    const [, year, month = "01", day = "01", hour = "00", minute = "00"] =
      /^(?:D:)?(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?/.exec(text) ?? [];
    if (!year) return "";
    const [y, m, d] = [Number(year), Number(month) - 1, Number(day)];
    // The clock of whoever wrote it, not of the reader.
    return new Date(
      Date.UTC(y, m, d, Number(hour), Number(minute)),
    ).toLocaleString(this.locale, {
      ...{ dateStyle: "medium", timeStyle: "short", timeZone: "UTC" },
    });
  }
  private readLayers() {
    this.layers.set(
      [...(this.config ?? [])].map(([id, { name, visible }]) => ({
        ...{ id, name: name || id, visible },
      })),
    );
  }
  setLayer(id: string, on: boolean) {
    this.config!.setVisibility(id, on);
    this.readLayers();
    this.pages!.shown = this.config!;
  }
  async follow({ dest }: Entry) {
    const pdf = this.pdf();
    const target = pdf && (await targetOf(pdf, dest));
    if (target) this.jump(target);
  }
  async take({ id, name }: Attached) {
    const content = await this.pdf()
      ?.getAttachmentContent(id)
      .catch(() => null);
    if (!content) return;
    const address = URL.createObjectURL(
      // Never shown as a page, whatever the file is.
      new Blob([content as Uint8Array<ArrayBuffer>], {
        type: "application/octet-stream",
      }),
    );
    const link = document.createElement("a");
    link.href = address;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 10_000);
  }

  // Showing and printing
  presenting = signal(false);
  /** The page that the presentation has reached. */
  reached = 0;
  presented() {
    this.presenting.set(false);
    if (this.reached) this.go(this.reached);
    this.reached = 0;
    this.focus();
  }
  printing = signal(0);
  async print() {
    const pdf = this.pdf();
    if (!pdf) return;
    this.failed.set("");
    this.printing.set(1);
    try {
      await printPdf(pdf, this.turn(), (n) => {
        if (!this.printing()) return false;
        this.printing.set(n);
        return true;
      });
    } catch {
      this.failed.set($localize`The pages could not be printed.`);
    }
    this.printing.set(0);
  }

  // Keyboard
  key(event: KeyboardEvent) {
    const key = event.key.toLowerCase();
    const mod = event.metaKey || event.ctrlKey;
    if (!this.pdf() || event.defaultPrevented) return;
    const field = (event.target as Element).matches("input, select");
    const run =
      key === "escape" && this.searching()
        ? () => this.search(false)
        : mod
          ? {
              f: () => this.search(true),
              g: () => this.next(event.shiftKey ? -1 : 1),
              p: () => this.print(),
              "+": () => this.zoom(1),
              "=": () => this.zoom(1),
              "-": () => this.zoom(-1),
              "0": () => this.sized("1"),
            }[key]
          : field || event.altKey
            ? undefined
            : {
                "+": () => this.zoom(1),
                "=": () => this.zoom(1),
                "-": () => this.zoom(-1),
                "0": () => this.sized("wide"),
                r: () => this.rotate(event.shiftKey ? -90 : 90),
                n: () => this.step(1),
                p: () => this.step(-1),
                h: () => this.hand.set(!this.hand()),
                "/": () => this.search(true),
                home: () => this.go(1),
                end: () => this.go(this.count()),
                arrowright: () => this.sideways(1),
                arrowleft: () => this.sideways(-1),
              }[key];
    if (!run) return;
    event.preventDefault();
    event.stopPropagation();
    run();
  }
  /** Turns the page, or moves a page that is wider than the view. */
  private sideways(by: 1 | -1) {
    const place = this.place().nativeElement;
    if (place.scrollWidth > place.clientWidth + 2) place.scrollLeft += by * 60;
    else this.step(by);
  }
}
