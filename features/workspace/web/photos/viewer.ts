import { NgTemplateOutlet } from "@angular/common";
import {
  Component,
  computed,
  effect,
  inject,
  input,
  LOCALE_ID,
  signal,
  untracked,
  viewChild,
  type ElementRef,
  type OnDestroy,
} from "@angular/core";
import { Preview } from "../assets/preview";
import { Copy } from "../copy";
import {
  channels,
  grids,
  PhotoEngine,
  unchanged,
  usualLook,
  type Counts,
  type Look,
} from "./engine";
import { exposure, spelled } from "./exif";
import { Frames } from "./frames";
import { inspect, type Report } from "./inspect";
import { readXmp, Vector, type Layer } from "./layers";
import * as names from "./names";
import {
  fitted,
  mirrored,
  moved,
  zoomed,
  type Point,
  type Size,
  type View,
} from "./view";

type Tab = "info" | "adjust" | "view" | "layers" | "frames";
type Fact = { name: string; value: string };
/** More pixels than this take more memory than a browser gives to a page. */
const mostPixels = 300_000_000;
const start: View = {
  ...{ x: 0, y: 0, zoom: 1, angle: 0 },
  ...{ flipX: false, flipY: false },
};

/** Looks at a picture closely, and at what its file tells about it. */
@Component({
  selector: "lit-photo",
  imports: [Copy, NgTemplateOutlet, Preview],
  templateUrl: "./viewer.html",
  host: { class: "viewer-view" },
})
export class PhotoViewer implements OnDestroy {
  private locale = inject(LOCALE_ID);
  name = input.required<string>();
  type = input.required<string>();
  address = input.required<string>();
  private whole = viewChild<ElementRef<HTMLElement>>("whole");
  private stage = viewChild<ElementRef<HTMLElement>>("stage");
  private canvas = viewChild<ElementRef<HTMLCanvasElement>>("canvas");
  private area = viewChild<ElementRef<HTMLElement>>("area");
  private engine?: PhotoEngine;
  private size?: Size;

  state = signal<"loading" | "shown" | "plain">("loading");
  problem = signal("");
  look = signal<Look>(usualLook);
  view = signal<View>(start);
  fits = signal(true);
  /** Quarters are turned with buttons, and the rest with a slider. */
  tilt = signal(0);
  panel = signal(matchMedia("(min-width: 900px)").matches);
  full = signal(false);
  tab = signal<Tab>("info");
  report = signal<Report | undefined>(undefined);
  vector = signal(false);
  spot = signal<{ hex: string; text: string } | undefined>(undefined);
  private counts = signal<Counts | undefined>(undefined);
  spoken = computed(() => $localize`Picture ${this.name()}:name:`);
  percent = computed(() =>
    this.view().zoom.toLocaleString(this.locale, {
      style: "percent",
      maximumFractionDigits: this.view().zoom < 0.1 ? 1 : 0,
    }),
  );
  edited = computed(() => {
    const look = this.look();
    return Object.entries(unchanged).some(
      ([key, value]) => look[key as keyof typeof unchanged] !== value,
    );
  });
  tabs = computed(() => {
    const all: { value: Tab; name: string }[] = [
      { value: "info", name: $localize`Info` },
      { value: "adjust", name: $localize`Adjust` },
      { value: "view", name: $localize`View` },
    ];
    if (this.vector()) all.push({ value: "layers", name: $localize`Layers` });
    if (this.frameCount() > 1)
      all.push({ value: "frames", name: $localize`Frames` });
    return all;
  });
  sliders = names.sliders;
  channels = channels;
  channelNames = names.channelNames;
  grids = grids;
  gridNames = names.gridNames;
  kindOf = names.kindOf;
  unchanged = unchanged;
  reset = { ...unchanged, original: false };
  formats = [
    { type: "image/png", name: "PNG" },
    { type: "image/jpeg", name: "JPEG" },
    { type: "image/webp", name: "WebP" },
  ];
  placeName = $localize`Place`;
  metadataName = $localize`Metadata`;
  short = (x: number) =>
    x.toLocaleString(this.locale, { maximumFractionDigits: 2 });
  private number = (x: number, digits = 0) =>
    x.toLocaleString(this.locale, { maximumFractionDigits: digits });

  // What the file tells
  facts = computed((): Fact[] => {
    const report = this.report();
    const size = this.shownSize();
    if (!report || !size) return [];
    const { width, height } = size;
    const n = this.number;
    const vector = this.vector();
    const pixels = width * height;
    const kind = this.type()
      .replace(/^image\/|\+xml$/g, "")
      .toUpperCase();
    const how = [
      kind,
      report.lossless === true && $localize`lossless`,
      report.lossless === false && $localize`lossy`,
      report.steps && $localize`progressive`,
    ].filter(Boolean);
    const inches =
      report.density && [width, height].map((x) => x / report.density!);
    const print =
      inches && inches.map((x) => n(x * 2.54, 1)).join(" × ") + " cm";
    const turns =
      report.width && report.width !== width && report.width === height;
    const picture = this.picture();
    const all: [string, string | false | undefined | 0][] = [
      [$localize`Format`, how.join(", ")],
      [
        vector ? $localize`Size` : $localize`Resolution`,
        `${n(width, 2)} × ${n(height, 2)} px`,
      ],
      [$localize`Megapixels`, !vector && n(pixels / 1e6, pixels < 1e6 ? 3 : 1)],
      [$localize`Aspect ratio`, ratio(width, height, n)],
      [
        $localize`Stored as`,
        turns && `${n(report.width)} × ${n(report.height)} px`,
      ],
      [$localize`Color mode`, names.modeOf(report)],
      [
        report.mode === "indexed"
          ? $localize`Bits for each pixel`
          : $localize`Bits for each channel`,
        report.bits && n(report.bits),
      ],
      [$localize`Chroma sampling`, report.sampling],
      [$localize`Color profile`, report.profile?.name || report.profile?.space],
      [
        $localize`Quality`,
        report.quality && $localize`about ${report.quality}:percent: %`,
      ],
      [$localize`Density`, report.density && n(report.density) + " ppi"],
      [$localize`Printed`, print],
      [
        $localize`Frames`,
        report.frames &&
          `${n(report.frames)} · ${n((report.duration ?? 0) / 1000, 2)} s`,
      ],
      [
        $localize`Repeats`,
        report.frames &&
          report.loops !== undefined &&
          (report.loops ? n(report.loops) : $localize`without an end`),
      ],
      [$localize`Elements`, picture && n(picture.elements)],
      [$localize`Fonts`, picture?.fonts.join(", ")],
      [$localize`File size`, sizeOf(this.fileSize(), n)],
    ];
    return all
      .filter((x): x is [string, string] => !!x[1])
      .map(([name, value]) => ({ name, value }));
  });
  /** What the camera wrote, in the words of people. */
  shot = computed((): Fact[] => {
    const { image, photo } = this.report()?.exif ?? {};
    if (!image || !photo) return [];
    const text = (x: unknown) => (typeof x === "string" ? x : "");
    const number = (x: unknown) =>
      typeof x === "number" && isFinite(x) ? x : undefined;
    const [make, model] = [text(image["Make"]), text(image["Model"])];
    const f = number(photo["FNumber"]);
    const time = number(photo["ExposureTime"]);
    const [focal, same] = [
      number(photo["FocalLength"]),
      number(photo["FocalLengthIn35mmFilm"]),
    ];
    const bias = number(photo["ExposureBiasValue"]);
    const iso = [photo["ISOSpeedRatings"]].flat()[0];
    const all: [string, string][] = [
      [
        $localize`Camera`,
        model.startsWith(make) ? model : `${make} ${model}`.trim(),
      ],
      [$localize`Lens`, text(photo["LensModel"])],
      [
        $localize`Taken`,
        this.date(
          text(photo["DateTimeOriginal"]) || text(image["DateTime"]),
          text(photo["OffsetTimeOriginal"]),
        ),
      ],
      [$localize`Exposure time`, time ? exposure(time) : ""],
      [$localize`Aperture`, f ? "f/" + this.number(f, 1) : ""],
      [$localize`Sensitivity`, iso ? "ISO " + iso : ""],
      [
        $localize`Focal length`,
        !focal
          ? ""
          : same
            ? $localize`${this.number(focal, 1)}:length: mm, like ${same}:full: mm on 35 mm film`
            : this.number(focal, 1) + " mm",
      ],
      [
        $localize`Exposure correction`,
        bias ? this.number(bias, 2) + " EV" : "",
      ],
      [$localize`Program`, names.programOf(photo["ExposureProgram"])],
      [$localize`Metering`, names.meteringOf(photo["MeteringMode"])],
      [$localize`Flash`, names.flashOf(photo["Flash"])],
      [$localize`White balance`, names.balanceOf(photo["WhiteBalance"])],
      [$localize`Software`, text(image["Software"])],
      [$localize`Author`, text(image["Artist"])],
      [$localize`Copyright`, text(image["Copyright"])],
      [$localize`Description`, text(image["ImageDescription"])],
    ];
    return all
      .filter(([, value]) => value)
      .map(([name, value]) => ({ name, value }));
  });
  place = computed(() => {
    const place = this.report()?.place;
    if (!place) return;
    const { latitude, longitude, altitude, direction } = place;
    const numbers = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
    const [mlat, mlon] = [latitude.toFixed(6), longitude.toFixed(6)];
    const query = new URLSearchParams({ mlat, mlon });
    const above = altitude !== undefined && this.number(altitude, 1);
    const to = direction !== undefined && this.number(direction);
    return {
      spelled: spelled(place),
      numbers,
      map: `https://www.openstreetmap.org/?${query}#map=16/${mlat}/${mlon}`,
      more: [
        above && $localize`${above}:height: m above the sea`,
        to && $localize`Camera pointed to ${to}:degrees:°`,
      ].filter((x): x is string => !!x),
    };
  });
  groups = signal<Report["groups"]>([]);
  allText = computed(() =>
    this.groups()
      .map(({ name, fields }) =>
        [name, ...fields.map(([key, value]) => `${key}: ${value}`)].join("\n"),
      )
      .join("\n\n"),
  );
  histogram = computed(() => {
    const counts = this.counts();
    if (!counts?.all) return;
    const { red, green, blue, light, all } = counts;
    // A few peaks, such as a white background, would press down the rest.
    const inner = [red, green, blue].flatMap((x) => [...x.subarray(1, 255)]);
    const top = Math.max(1, ...inner) * 1.05;
    const line = (x: Uint32Array) =>
      [...x].map(
        (n, i) => `${i} ${(84 - Math.min(1, n / top) * 82).toFixed(1)}`,
      );
    const filled = (x: Uint32Array) => `M0 84L${line(x).join("L")}L255 84Z`;
    let sum = 0;
    light.forEach((n, i) => (sum += n * i));
    const part = (n: number) =>
      (n / all).toLocaleString(this.locale, {
        style: "percent",
        maximumFractionDigits: 1,
      });
    return {
      red: filled(red),
      green: filled(green),
      blue: filled(blue),
      light: `M${line(light).join("L")}`,
      spoken: $localize`Average brightness ${part(sum / 255)}:average:, black ${part(light[0])}:black:, white ${part(light[255])}:white:`,
    };
  });
  private shownSize = signal<Size | undefined>(undefined);
  private fileSize = signal(0);
  private date(text: string, zone: string) {
    const [, y, m, d, time] =
      /^(\d{4}):(\d\d):(\d\d)[ T](\d\d:\d\d(?::\d\d)?)/.exec(text) ?? [];
    if (!y) return text;
    // The time is that of the place, wherever it is looked at.
    const date = new Date(`${y}-${m}-${d}T${time}Z`);
    if (isNaN(+date)) return text;
    const shown = date.toLocaleString(this.locale, {
      ...({ dateStyle: "medium", timeStyle: "medium" } as const),
      timeZone: "UTC",
    });
    return zone ? `${shown} ${zone}` : shown;
  }

  // Opening
  private resized = new ResizeObserver(() => this.measure());
  private onFull = () => this.full.set(!!document.fullscreenElement);
  constructor() {
    effect(() => {
      const [type, address] = [this.type(), this.address()];
      const [canvas, stage] = [this.canvas(), this.stage()];
      if (canvas && stage) untracked(() => void this.open(type, address));
    });
    effect((clean) => {
      const area = this.area()?.nativeElement;
      if (!area) return;
      // Angular listens passively, and the page must not scroll here.
      area.addEventListener("wheel", this.wheel, { passive: false });
      clean(() => area.removeEventListener("wheel", this.wheel));
    });
    document.addEventListener("fullscreenchange", this.onFull);
  }
  ngOnDestroy() {
    this.turnNumber++;
    this.resized.disconnect();
    document.removeEventListener("fullscreenchange", this.onFull);
    this.forget();
    this.engine?.stop();
    this.engine = undefined;
  }
  private turnNumber = 0;
  private image?: ImageBitmap;
  private forget() {
    clearTimeout(this.timer);
    this.playing.set(false);
    this.frames?.stop();
    this.frames = undefined;
    this.frameCount.set(0);
    this.image?.close();
    this.image = undefined;
  }
  private async open(type: string, address: string) {
    const turn = ++this.turnNumber;
    this.forget();
    this.state.set("loading");
    this.counts.set(undefined);
    this.picture.set(undefined);
    this.vector.set(type === "image/svg+xml");
    this.look.set(usualLook);
    this.view.set(start);
    this.tilt.set(0);
    this.fits.set(true);
    this.tab.set("info");
    try {
      this.engine ??= new PhotoEngine(this.canvas()!.nativeElement);
    } catch {
      return this.giveUp(
        $localize`This browser cannot draw the viewer, so only the picture is shown.`,
      );
    }
    const { engine } = this;
    engine.look = usualLook;
    engine.counted = (counts) => this.counts.set(counts);
    this.resized.observe(this.stage()!.nativeElement);
    try {
      const bytes = await bytesOf(address);
      const report = await inspect(bytes, type);
      if (turn !== this.turnNumber) return;
      this.fileSize.set(bytes.length);
      this.report.set(report);
      this.groups.set([
        ...report.groups,
        ...(report.xmp ? [{ name: "XMP", fields: readXmp(report.xmp) }] : []),
      ]);
      if (this.vector()) await this.openVector(bytes, turn);
      else {
        if (report.width * report.height > mostPixels) throw Error("Too large");
        const image = await createImageBitmap(new Blob([bytes], { type }));
        if (turn !== this.turnNumber) return image.close();
        this.image = image;
        this.present({
          image,
          width: image.width,
          height: image.height,
          vector: false,
        });
      }
      if (turn !== this.turnNumber) return;
      this.state.set("shown");
      this.fit();
      if ((report.frames ?? 0) > 1) await this.openFrames(bytes, type, turn);
    } catch {
      if (turn === this.turnNumber)
        this.giveUp(
          $localize`The viewer could not read this picture. It may be damaged or too large.`,
        );
    }
  }
  private giveUp(problem: string) {
    this.problem.set(problem);
    this.resized.disconnect();
    this.forget();
    this.engine?.stop();
    this.engine = undefined;
    this.state.set("plain");
  }
  private present(source: Parameters<PhotoEngine["show"]>[0]) {
    const { width, height } = source;
    this.size = { width, height };
    this.shownSize.set(this.size);
    this.engine?.show(source);
  }

  // Layers of vector pictures
  picture = signal<Vector | undefined>(undefined);
  mostLayers = 300;
  pointed = signal<number | undefined>(undefined);
  private hidden = signal<ReadonlySet<number>>(new Set());
  private opened = signal<ReadonlySet<number>>(new Set());
  hiddenCount = computed(() => this.hidden().size);
  isHidden = (id: number) => this.hidden().has(id);
  isOpen = (id: number) => this.opened().has(id);
  private async openVector(bytes: Uint8Array<ArrayBuffer>, turn: number) {
    const picture = new Vector(new TextDecoder().decode(bytes));
    this.hidden.set(new Set());
    this.pointed.set(undefined);
    // A single group around everything is no choice, so it is open.
    const opened = new Set<number>();
    for (let all = picture.layers; all.length === 1; all = all[0].children)
      opened.add(all[0].id);
    this.opened.set(opened);
    await this.paint(picture);
    if (turn !== this.turnNumber) return;
    this.picture.set(picture);
    if (picture.facts.length)
      this.groups.update((all) => [
        {
          name: "SVG",
          fields: picture.facts.map(({ name, value }): [string, string] => [
            name,
            value,
          ]),
        },
        ...all,
      ]);
  }
  private painting = 0;
  private async paint(picture: Vector) {
    const turn = ++this.painting;
    const image = new Image();
    image.src = picture.address();
    await image.decode();
    if (turn !== this.painting) return;
    const { width, height } = picture;
    this.present({ image, width, height, vector: true });
  }
  private async repaint() {
    const picture = this.picture();
    if (!picture) return;
    picture.hidden.clear();
    this.hidden().forEach((id) => picture.hidden.add(id));
    picture.only = this.pointed();
    await this.paint(picture).catch(() => {});
  }
  private toggled(all: ReadonlySet<number>, id: number) {
    const next = new Set(all);
    if (!next.delete(id)) next.add(id);
    return next;
  }
  toggleOpen(id: number) {
    this.opened.update((all) => this.toggled(all, id));
  }
  toggleLayer(id: number) {
    this.hidden.update((all) => this.toggled(all, id));
    void this.repaint();
  }
  point(id: number) {
    this.pointed.set(this.pointed() === id ? undefined : id);
    void this.repaint();
  }
  showAll() {
    this.hidden.set(new Set());
    this.pointed.set(undefined);
    void this.repaint();
  }
  private called = ({ name, tag }: Layer) => name || names.kindOf(tag);
  shownName = (x: Layer) => $localize`Show ${this.called(x)}:layer:`;
  insideName = (x: Layer) => $localize`Inside of ${this.called(x)}:layer:`;

  // Frames of animated pictures
  private frames?: Frames;
  private timer = 0;
  frameCount = signal(0);
  frame = signal(0);
  frameTime = signal(0);
  playing = signal(false);
  private async openFrames(
    bytes: Uint8Array<ArrayBuffer>,
    type: string,
    turn: number,
  ) {
    const frames = await Frames.open(bytes.slice().buffer, type).catch(
      () => undefined,
    );
    if (turn !== this.turnNumber) return frames?.stop();
    if (!frames) return;
    this.frames = frames;
    this.frame.set(0);
    this.frameCount.set(frames.count);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.play(!still);
    if (still) await this.goTo(0);
  }
  async goTo(index: number, playing = false) {
    const { frames } = this;
    if (!frames) return;
    if (!playing) this.play(false);
    const count = frames.count;
    const at = ((index % count) + count) % count;
    this.frame.set(at);
    const found = await frames.get(at).catch(() => undefined);
    if (!found) return;
    // Another one was chosen in the meantime.
    if (frames === this.frames && this.frame() === at) {
      const image = await createImageBitmap(found.image);
      if (frames === this.frames && this.frame() === at) {
        this.image?.close();
        this.image = image;
        this.present({
          ...{ image, width: image.width, height: image.height },
          vector: false,
        });
        this.frameTime.set(Math.round(found.time));
      } else image.close();
    }
    found.image.close();
    return found.time;
  }
  play(on: boolean) {
    clearTimeout(this.timer);
    this.playing.set(on);
    if (!on) return;
    const next = async () => {
      const began = performance.now();
      const time = await this.goTo(this.frame() + 1, true);
      if (!this.playing()) return;
      // A damaged frame ends it.
      if (time === undefined) return this.playing.set(false);
      const left = time - (performance.now() - began);
      this.timer = window.setTimeout(next, Math.max(0, left));
    };
    this.timer = window.setTimeout(next, this.frameTime() || 100);
  }

  // Changes
  set(changes: Partial<Look>) {
    this.engine?.set(changes);
    if (this.engine) this.look.set(this.engine.look);
  }
  change(key: keyof typeof unchanged, value: number) {
    this.set({ [key]: value, original: false });
  }

  // Looking around
  private get dots() {
    return window.devicePixelRatio || 1;
  }
  private get screen(): Size {
    const { clientWidth = 0, clientHeight = 0 } =
      this.stage()?.nativeElement ?? {};
    return {
      width: Math.round(clientWidth * this.dots),
      height: Math.round(clientHeight * this.dots),
    };
  }
  private measure() {
    this.engine?.resize(this.screen);
    if (this.fits()) this.fit();
  }
  private see(view: View, fits = false) {
    this.view.set(view);
    this.fits.set(fits);
    this.engine?.turn(view);
  }
  fit() {
    const { size, screen } = this;
    if (!size || !screen.width) return;
    // Some space stays around it.
    const inside = {
      width: Math.max(1, screen.width - 24 * this.dots),
      height: Math.max(1, screen.height - 24 * this.dots),
    };
    this.engine?.resize(screen);
    this.see(fitted(this.view(), size, inside, this.vector()), true);
  }
  zoomTo(zoom: number, at?: Point) {
    this.see(zoomed(this.view(), zoom, at));
  }
  zoomBy(by: number, at?: Point) {
    this.zoomTo(this.view().zoom * by, at);
  }
  turnBy(degrees: number) {
    this.angled(this.view().angle + degrees);
  }
  straighten(tilt: number) {
    this.angled(this.view().angle - this.tilt() + tilt);
    this.tilt.set(tilt);
  }
  private angled(angle: number) {
    const near = ((angle % 360) + 360) % 360;
    this.view.update((view) => ({ ...view, angle: near }));
    if (this.fits()) this.fit();
    else this.see(this.view());
  }
  mirror(way: "flipX" | "flipY") {
    this.tilt.set(-this.tilt());
    this.see(mirrored(this.view(), way), this.fits());
  }
  private at({ clientX, clientY }: MouseEvent): Point {
    const { left, top, width, height } =
      this.stage()!.nativeElement.getBoundingClientRect();
    return {
      x: (clientX - left - width / 2) * this.dots,
      y: (clientY - top - height / 2) * this.dots,
    };
  }
  private wheel = (event: WheelEvent) => {
    event.preventDefault();
    const lines = event.deltaMode === 1 ? 24 : 1;
    // Pinching on a trackpad arrives as a slower wheel with Control.
    const speed = event.ctrlKey ? 0.01 : 0.002;
    const by = Math.max(-240, Math.min(240, event.deltaY * lines));
    this.zoomBy(Math.exp(-by * speed), this.at(event));
    this.lookAt(this.at(event));
  };
  private pointers = new Map<number, Point>();
  press(event: PointerEvent) {
    if (event.button > 1) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, this.at(event));
  }
  move(event: PointerEvent) {
    const at = this.at(event);
    const before = this.pointers.get(event.pointerId);
    if (!before) return this.lookAt(at);
    const other = [...this.pointers].find(
      ([id]) => id !== event.pointerId,
    )?.[1];
    this.pointers.set(event.pointerId, at);
    if (!this.size) return;
    if (!other)
      return this.see(
        moved(
          this.view(),
          { x: at.x - before.x, y: at.y - before.y },
          this.size,
        ),
      );
    // Two fingers zoom around the middle of both, which may move too.
    const way = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
    const middle = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 };
    const by = way(at, other) / Math.max(1, way(before, other));
    const shift = { x: (at.x - before.x) / 2, y: (at.y - before.y) / 2 };
    this.see(
      zoomed(
        moved(this.view(), shift, this.size),
        this.view().zoom * by,
        middle,
      ),
    );
  }
  release(event: PointerEvent) {
    this.pointers.delete(event.pointerId);
  }
  toggleZoom(event: MouseEvent) {
    if (this.view().zoom === 1 && !this.fits()) this.fit();
    else this.zoomTo(1, this.at(event));
  }
  key(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey || !this.size) return;
    const step = (event.shiftKey ? 200 : 40) * this.dots;
    const go = (x: number, y: number) =>
      this.see(moved(this.view(), { x: x * step, y: y * step }, this.size!));
    const keys: Record<string, () => void> = {
      ArrowLeft: () => go(1, 0),
      ArrowRight: () => go(-1, 0),
      ArrowUp: () => go(0, 1),
      ArrowDown: () => go(0, -1),
      "+": () => this.zoomBy(1.25),
      "=": () => this.zoomBy(1.25),
      "-": () => this.zoomBy(0.8),
      "0": () => this.fit(),
      "1": () => this.zoomTo(1),
      r: () => this.turnBy(90),
      R: () => this.turnBy(-90),
    };
    const run = keys[event.key];
    if (!run) return;
    event.preventDefault();
    run();
    // Without a pointer, the middle is what is looked at.
    this.lookAt({ x: 0, y: 0 });
  }
  private looking = 0;
  private lookAt(at: Point) {
    cancelAnimationFrame(this.looking);
    this.looking = requestAnimationFrame(() => {
      const place = this.engine?.under(at);
      if (!place) return this.spot.set(undefined);
      const [r, g, b, a] = this.engine!.colorAt(place);
      const hex =
        "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
      const opacity = a < 255 ? ` · ${Math.round(a / 2.55)} %` : "";
      this.spot.set({
        hex,
        text: `${place.x}, ${place.y} · ${hex} · ${r} ${g} ${b}${opacity}`,
      });
    });
  }

  // Out of here
  saving = signal(false);
  saveNote = signal("");
  async save(type: string, name: string) {
    this.saving.set(true);
    this.saveNote.set($localize`Saving…`);
    const picture = await this.engine?.picture(type).catch(() => null);
    this.saving.set(false);
    this.saveNote.set("");
    // Browsers that cannot write a format write PNG, which would be a lie.
    if (picture?.type !== type)
      return this.saveNote.set(
        $localize`This browser cannot save the picture as ${name}:format:.`,
      );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(picture);
    a.download =
      this.name().replace(/\.[^.]*$/, "") +
      "." +
      type.replace("image/", "").replace("jpeg", "jpg");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }
  toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void this.whole()
        ?.nativeElement.requestFullscreen()
        .catch(() => {});
  }
}

async function bytesOf(address: string): Promise<Uint8Array<ArrayBuffer>> {
  // The security policy lets nothing be fetched from inside of an address.
  const [, coded] = /^data:[^,]*;base64,(.*)$/.exec(address) ?? [];
  if (coded) return Uint8Array.from(atob(coded), (x) => x.charCodeAt(0));
  const response = await fetch(address);
  if (!response.ok) throw Error(address);
  return new Uint8Array(await response.arrayBuffer());
}
function sizeOf(bytes: number, n: (x: number, digits?: number) => string) {
  return bytes < 1024
    ? `${n(bytes)} B`
    : bytes < 1024 ** 2
      ? `${n(bytes / 1024, 1)} KiB`
      : `${n(bytes / 1024 ** 2, 2)} MiB`;
}
function ratio(
  width: number,
  height: number,
  n: (x: number, digits?: number) => string,
) {
  const exact = width / height;
  // Cameras are often a few pixels away from the ratio they promise.
  for (const [a, b] of [
    ...[
      [1, 1],
      [5, 4],
      [4, 3],
      [3, 2],
      [16, 10],
      [16, 9],
      [2, 1],
      [21, 9],
    ],
  ])
    for (const [x, y] of [
      [a, b],
      [b, a],
    ])
      if (Math.abs(exact / (x / y) - 1) < 0.005) return `${x}:${y}`;
  return n(exact, 2) + ":1";
}
