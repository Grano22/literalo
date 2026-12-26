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
import type { AssetFormat } from "../../../../packages/shared/files";
import {
  ModelEngine,
  usualLook,
  type Facts,
  type Look,
  type Side,
} from "./engine";
import { openModel } from "./files";
import { Missing } from "./load";
import type { Matcap, Surface } from "./surfaces";

type Axis = {
  side: Side;
  x: number;
  y: number;
  depth: number;
  letter: string;
  color: string;
};
const letters: Partial<Record<Side, string>> = {
  right: "X",
  top: "Y",
  front: "Z",
};
const colors: Record<Side, string> = {
  ...{ right: "#c2334d", left: "#c2334d", top: "#3f7d20", bottom: "#3f7d20" },
  ...{ front: "#2563c9", back: "#2563c9" },
};

/** Looks at a 3D file from all sides, and at what it is made of. */
@Component({
  selector: "lit-model",
  templateUrl: "./viewer.html",
  host: { class: "viewer-view" },
})
export class ModelViewer implements OnDestroy {
  private locale = inject(LOCALE_ID);
  name = input.required<string>();
  type = input.required<AssetFormat>();
  address = input.required<string>();
  private frame = viewChild.required<ElementRef<HTMLElement>>("frame");
  private stage = viewChild.required<ElementRef<HTMLElement>>("stage");
  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>("canvas");
  private solid = viewChild.required<ElementRef<HTMLElement>>("solid");
  private flat = viewChild.required<ElementRef<HTMLElement>>("flat");
  engine?: ModelEngine;
  look = signal<Look>(usualLook);
  facts = signal<Facts | undefined>(undefined);
  parts = signal(0);
  missing = signal<string[]>([]);
  axes = signal<Axis[]>([]);
  state = signal<"loading" | "shown" | "failed">("loading");
  problem = signal("");
  busy = signal(false);
  /** Whoever began to look around needs no hint any more. */
  known = signal(false);
  repeating = computed(
    () =>
      this.look().surface === "uv" ||
      (this.look().view !== "3d" && this.look().map === "checker"),
  );
  panel = signal(matchMedia("(min-width: 900px)").matches);
  full = signal(false);
  working = $localize`Computing…`;
  spoken = computed(() => $localize`3D model ${this.name()}:name:`);
  hint = computed(() =>
    this.look().view === "2d"
      ? $localize`Drag to move, scroll to zoom.`
      : this.look().walking
        ? $localize`W A S D to walk, E and Q for up and down, Shift to run, drag to look around.`
        : $localize`Drag to turn, right button to move, scroll to zoom. Arrow keys, + and − work too.`,
  );
  views: { value: Look["view"]; name: string }[] = [
    { value: "3d", name: $localize`3D` },
    { value: "both", name: $localize`3D + 2D` },
    { value: "2d", name: $localize`2D` },
  ];
  surfaceGroups: { name: string; all: { value: Surface; name: string }[] }[] = [
    {
      name: $localize`Material`,
      all: [
        { value: "final", name: $localize`Final picture` },
        { value: "base", name: $localize`Base color` },
        { value: "metalness", name: $localize`Metalness` },
        { value: "roughness", name: $localize`Roughness` },
        { value: "specular", name: $localize`Specular` },
        { value: "normalMap", name: $localize`Normal map` },
        { value: "occlusion", name: $localize`Occlusion` },
        { value: "emission", name: $localize`Emission` },
      ],
    },
    {
      name: $localize`Geometry`,
      all: [
        { value: "matcap", name: $localize`MatCap` },
        { value: "normals", name: $localize`Vertex normals` },
        { value: "uv", name: $localize`UV checker` },
        { value: "xray", name: $localize`X-ray` },
        { value: "none", name: $localize`Only lines` },
      ],
    },
  ];
  matcaps: { value: Matcap; name: string }[] = [
    { value: "clay", name: $localize`Clay` },
    { value: "metal", name: $localize`Metal` },
    { value: "pearl", name: $localize`Pearl` },
  ];
  lines = [
    {
      ...({ on: "wire", color: "wireColor" } as const),
      name: $localize`Wireframe`,
      colorName: $localize`Color of the wireframe`,
    },
    {
      ...({ on: "edges", color: "edgeColor" } as const),
      name: $localize`Edges`,
      colorName: $localize`Color of the edges`,
    },
    {
      ...({ on: "needles", color: "needleColor" } as const),
      name: $localize`Normals as lines`,
      colorName: $localize`Color of the normals`,
    },
  ];
  directions: { value: Look["direction"]; name: string }[] = [
    { value: "all", name: $localize`All sides` },
    { value: "x", name: $localize`Left and right` },
    { value: "y", name: $localize`Up and down` },
    { value: "z", name: $localize`Front and back` },
  ];
  sideNames: Record<Side, string> = {
    right: $localize`From the right`,
    left: $localize`From the left`,
    top: $localize`From above`,
    bottom: $localize`From below`,
    front: $localize`From the front`,
    back: $localize`From behind`,
  };
  private mapNames: { value: Look["map"]; name: string }[] = [
    { value: "base", name: $localize`Base color` },
    { value: "metalness", name: $localize`Metalness` },
    { value: "roughness", name: $localize`Roughness` },
    { value: "normalMap", name: $localize`Normal map` },
    { value: "occlusion", name: $localize`Occlusion` },
    { value: "emission", name: $localize`Emission` },
    { value: "opacity", name: $localize`Opacity` },
    { value: "checker", name: $localize`UV checker` },
    { value: "nothing", name: $localize`Only the layout` },
  ];
  /** Textures that the chosen material has. */
  maps = computed(() => {
    const own = this.facts()?.maps[this.look().material] ?? [];
    return this.mapNames.filter(
      ({ value }) =>
        value === "checker" ||
        value === "nothing" ||
        own.some((x) => x === value),
    );
  });
  asMatcap = (value: string) => value as Matcap;
  asMap = (value: string) => value as Look["map"];
  unnamed = (i: number) => $localize`Material ${i + 1}:number:`;
  number = (x: number) => x.toLocaleString(this.locale);
  short = (x: number) =>
    x.toLocaleString(this.locale, { maximumSignificantDigits: 4 });
  private resized = new ResizeObserver(() => this.measure());
  private onFull = () => this.full.set(!!document.fullscreenElement);

  constructor() {
    effect(() => {
      const [name, type, address] = [this.name(), this.type(), this.address()];
      untracked(() => void this.open(name, type, address));
    });
    document.addEventListener("fullscreenchange", this.onFull);
  }
  ngOnDestroy() {
    this.resized.disconnect();
    document.removeEventListener("fullscreenchange", this.onFull);
    this.close();
  }
  private close() {
    this.engine?.stop();
    this.engine = undefined;
  }
  private measure() {
    const { clientWidth, clientHeight } = this.stage().nativeElement;
    this.engine?.resize(clientWidth, clientHeight);
  }
  private opening = 0;
  private async open(name: string, type: AssetFormat, address: string) {
    const turn = ++this.opening;
    // Renaming an asset does not change its file.
    if (this.engine) return;
    this.state.set("loading");
    let engine: ModelEngine;
    try {
      const elements = [this.canvas(), this.solid(), this.flat()] as const;
      engine = new ModelEngine(
        elements[0].nativeElement as HTMLCanvasElement,
        elements[1].nativeElement,
        elements[2].nativeElement,
      );
    } catch {
      return this.fail(
        $localize`This browser cannot draw in 3D. Turn on hardware acceleration, or use another browser.`,
      );
    }
    this.engine = engine;
    engine.drawn = () => this.turned();
    engine.working = (busy) => {
      this.busy.set(busy);
      this.parts.set(engine.partCount);
    };
    this.resized.observe(this.stage().nativeElement);
    this.measure();
    try {
      const response = await fetch(address);
      if (!response.ok) throw new TypeError(address);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const facts = await engine.load(await openModel(name, type, bytes));
      if (!facts || turn !== this.opening) return;
      this.facts.set(facts);
      this.parts.set(engine.partCount);
      this.missing.set(facts.missing);
      this.look.set(engine.look);
      const [first] = this.maps();
      if (!this.maps().some((x) => x.value === this.look().map))
        this.set({ map: first.value });
      this.state.set("shown");
    } catch (error) {
      if (this.engine !== engine) return;
      this.fail(
        error instanceof Missing
          ? $localize`The model needs these files: ${error.names.join(", ")}:names:. Add it again as a ZIP file with all of them.`
          : error instanceof TypeError && !navigator.onLine
            ? $localize`The model could not be loaded. Check the connection.`
            : $localize`The model could not be read. The file may be damaged or of a kind that is not supported.`,
      );
    }
  }
  private fail(problem: string) {
    this.problem.set(problem);
    this.state.set("failed");
  }
  set(changes: Partial<Look>) {
    const { engine } = this;
    if (!engine) return;
    const before = this.look();
    engine.set(changes);
    this.look.set(engine.look);
    this.parts.set(engine.partCount);
    if (
      changes.material !== undefined &&
      !this.maps().some((x) => x.value === engine.look.map)
    )
      this.set({ map: this.maps()[0].value });
    // The places of both views follow after the page is laid out.
    if (changes.view && changes.view !== before.view)
      requestAnimationFrame(() => this.measure());
  }
  put = <K extends keyof Look>(key: K, value: Look[K]) =>
    this.set({ [key]: value });
  walk() {
    this.set({
      walking: true,
      view: this.look().view === "2d" ? "3d" : this.look().view,
    });
    this.known.set(false);
    this.solid().nativeElement.focus();
  }
  private turned() {
    const reach = 36;
    this.axes.set(
      this.engine!.axes().map(({ side, x, y, near }) => ({
        side,
        x: x * reach,
        y: y * reach,
        depth: Math.round(near * 10) + 11,
        letter: letters[side] ?? "",
        color: colors[side],
      })),
    );
  }

  // Keys and the ball
  key(event: KeyboardEvent) {
    const { engine } = this;
    if (!engine || event.metaKey || event.ctrlKey || event.altKey) return;
    if (engine.key(event, true)) return event.preventDefault();
    const move = event.shiftKey ? 0.1 : 0;
    const steps: Record<string, () => void> = {
      ArrowLeft: () => (move ? engine.move(-move, 0) : engine.turn(-0.12, 0)),
      ArrowRight: () => (move ? engine.move(move, 0) : engine.turn(0.12, 0)),
      ArrowUp: () => (move ? engine.move(0, move) : engine.turn(0, -0.12)),
      ArrowDown: () => (move ? engine.move(0, -move) : engine.turn(0, 0.12)),
      "+": () => engine.zoom(0.88),
      "=": () => engine.zoom(0.88),
      "-": () => engine.zoom(1.14),
      "0": () => engine.fit(),
    };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    step();
  }
  private held?: { x: number; y: number; moved: boolean };
  grab(event: PointerEvent) {
    this.held = { x: event.clientX, y: event.clientY, moved: false };
  }
  roll(event: PointerEvent) {
    const { held } = this;
    if (!held || !event.buttons) return;
    const [x, y] = [event.clientX - held.x, event.clientY - held.y];
    if (!held.moved && Math.hypot(x, y) < 4) return;
    // Only now, because a click on a side has to reach its button.
    if (!held.moved)
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.held = { x: event.clientX, y: event.clientY, moved: true };
    this.engine?.turn(x * 0.015, y * 0.015);
  }
  face(side: Side) {
    if (!this.held?.moved) this.engine?.face(side);
    this.held = undefined;
  }
  async takePicture() {
    const picture = await this.engine?.picture();
    if (!picture) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(picture);
    a.download = this.name().replace(/\.[^.]*$/, "") + ".png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }
  toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void this.frame()
        .nativeElement.requestFullscreen()
        .catch(() => {});
  }
}
