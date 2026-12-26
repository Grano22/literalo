import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  model,
  OnDestroy,
  OnInit,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { maxAssetSize, type Item } from "../../../../packages/shared";
import { DiagramFields } from "../assets/diagram";
import { License } from "../assets/license";
import { fileAddress } from "../assets/preview";
import { toBase64 } from "../assets/staging";
import { label, spoken } from "../labels";
import { Workspace } from "../workspace";
import {
  boxOf,
  cluster,
  corrected,
  drawing,
  fromSvg,
  inserted,
  moved,
  paper,
  resize,
  toSvg,
  type Shape,
} from "./drawing";
import { figures, groups, type Figure, type Group } from "./figures";
import type { Point } from "./path";
import { Renderer } from "./renderer";
import { Scene } from "./scene";
import { createTools, type ToolId } from "./tools";
import { limit, recognize, type Found } from "./recognize";

type Stroke = { id: number; points: Point[] };
/** A correction that can still be changed. */
type Correction = {
  id: number;
  strokes: Point[][];
  original: Shape[];
  chosen: string;
  options: Found[];
};
const remembered = "literalo-figures";
const preset = figures.filter((x) => x.group === "Shapes").map((x) => x.id);

@Component({
  selector: "lit-designer",
  imports: [DiagramFields, License],
  templateUrl: "./designer.html",
  host: { "(keydown)": "shortcut($event)", "(window:pagehide)": "keep()" },
})
export class Designer implements OnInit, OnDestroy {
  private store = inject(Workspace);
  project = input.required<Item>();
  /** The illustration to change. Without it a new one is drawn. */
  asset = input<Item>();
  /** The diagram to draw, as chosen before. */
  diagram = model<Item["data"]>({});
  saved = output<string>();
  closed = output();
  label = label;
  spoken = spoken;
  figures = figures;
  groups = groups;
  tools: { id: ToolId; name: string; icon: string }[] = [
    {
      id: "pen",
      name: $localize`Pen`,
      icon: "M4 20l5-1L21 7l-4-4L5 15z M14 6l4 4",
    },
    {
      id: "select",
      name: $localize`Select`,
      icon: "M5 3l14 8-6 2-2 6z",
    },
    { id: "text", name: $localize`Text`, icon: "M5 6V4h14v2 M12 4v16 M9 20h6" },
    {
      id: "eraser",
      name: $localize`Eraser`,
      icon: "M8 20 3 15 14 4l7 7-9 9z M8 9l8 8 M8 20h13",
    },
  ];
  widths = [
    { value: 3, name: $localize`Thin` },
    { value: 6, name: $localize`Medium` },
    { value: 12, name: $localize`Thick` },
    { value: 24, name: $localize`Marker` },
  ];
  fills = [
    { value: 0, name: $localize`Empty` },
    { value: 0.2, name: $localize`Light` },
    { value: 1, name: $localize`Solid` },
  ];
  private own = [
    { value: "#17302a", name: $localize`Ink` },
    { value: "#087568", name: $localize`Green` },
    { value: "#1f5fbf", name: $localize`Blue` },
    { value: "#6b46b8", name: $localize`Purple` },
    { value: "#b3263f", name: $localize`Red` },
    { value: "#c65d00", name: $localize`Orange` },
    { value: "#e2b100", name: $localize`Yellow` },
  ];
  colors = computed(() => {
    const brand = (this.project().styleGuide ?? []).flatMap((entry) =>
      "color" in entry
        ? [
            {
              value: entry.color.toLowerCase(),
              name: label(entry.type) + " " + entry.color,
            },
          ]
        : [],
    );
    return [...brand, ...this.own].filter(
      (x, i, all) => all.findIndex((y) => y.value === x.value) === i,
    );
  });
  tool = signal<ToolId>("pen");
  color = signal("#17302a");
  width = signal(6);
  fill = signal(0);
  words = signal("");
  private scene = new Scene();
  private renderer!: Renderer;
  private handlers!: ReturnType<typeof createTools>;
  /** Counts the changes of the scene, which itself knows no signals. */
  private revision = signal(0);
  private read = <T>(value: () => T) =>
    computed(() => (this.revision(), value()));
  size = this.read(() => this.scene.size);
  canUndo = this.read(() => this.scene.canUndo);
  canRedo = this.read(() => this.scene.canRedo);
  selected = signal<number | null>(null);
  /** Names the selected shape for people who cannot see the frame. */
  chosen = computed(() => {
    this.revision();
    const shape = this.scene.get(this.selected());
    if (!shape) return "";
    const place = this.scene.all().indexOf(shape) + 1;
    return $localize`${this.nameOf(shape)}:shape: · ${place}:place: of ${this.scene.size}:count:`;
  });
  correcting = signal(true);
  enabled = signal<ReadonlySet<string>>(new Set(preset));
  correction = signal<Correction | null>(null);
  title = signal("");
  license = signal("Own work");
  problem = signal("");
  message = signal("");
  busy = signal(false);
  private base = viewChild.required<ElementRef<HTMLCanvasElement>>("base");
  private top = viewChild.required<ElementRef<HTMLCanvasElement>>("top");
  private resized = new ResizeObserver(() => this.fit());
  private pending: Stroke[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private keeping?: ReturnType<typeof setTimeout>;
  private drawing = false;
  private ready = false;
  private get draft() {
    return "literalo-drawing-" + (this.asset()?.id ?? this.project().id);
  }
  constructor() {
    try {
      const { on, ids } = JSON.parse(localStorage.getItem(remembered)!);
      this.correcting.set(on !== false);
      this.enabled.set(
        new Set(figures.map((x) => x.id).filter((id) => ids.includes(id))),
      );
    } catch {}
    effect(() => {
      const value = { on: this.correcting(), ids: [...this.enabled()] };
      try {
        localStorage.setItem(remembered, JSON.stringify(value));
      } catch {}
    });
  }
  async ngOnInit() {
    const { scene } = this;
    this.renderer = new Renderer(
      this.base().nativeElement,
      this.top().nativeElement,
      scene,
    );
    const repaint = scene.changed;
    scene.changed = (areas) => {
      repaint(areas);
      this.revision.update((n) => n + 1);
      this.keepSoon();
    };
    this.handlers = createTools({
      scene,
      renderer: this.renderer,
      style: () => ({
        color: this.color(),
        width: this.width(),
        fill: this.fill(),
      }),
      selected: this.selected,
      select: (id) => this.select(id),
      drawn: (id, points) => this.drawn(id, points),
      write: (point) => this.write(point),
      slack: 12,
    });
    this.resized.observe(this.base().nativeElement);
    const asset = this.asset();
    if (asset) {
      this.title.set(asset.title);
      const text = await fetch(fileAddress(asset))
        .then((response) => (response.ok ? response.text() : ""))
        .catch(() => "");
      const shapes = fromSvg(text);
      if (!shapes) {
        this.problem.set(
          $localize`This picture cannot be edited here. Only illustrations drawn in Literalo can.`,
        );
        return;
      }
      this.scene.load(shapes);
    }
    try {
      const kept = sessionStorage.getItem(this.draft);
      if (kept) {
        this.scene.load(drawing.parse(JSON.parse(kept)));
        this.message.set($localize`Your unsaved drawing is back.`);
      }
    } catch {}
    this.ready = true;
  }
  ngOnDestroy() {
    this.keep();
    clearTimeout(this.timer);
    this.resized.disconnect();
    this.renderer.stop();
  }
  private fit() {
    this.renderer.resize(
      this.base().nativeElement.clientWidth,
      Math.min(devicePixelRatio, 2),
    );
  }
  /** Writing the whole drawing is slow, so it waits for a pause. */
  private keepSoon() {
    if (this.ready) this.keeping ??= setTimeout(() => this.keep(), 500);
  }
  keep() {
    if (!this.keeping) return;
    clearTimeout(this.keeping);
    this.keeping = undefined;
    try {
      sessionStorage.setItem(this.draft, JSON.stringify(this.scene.all()));
    } catch {}
  }
  private step(run: () => void) {
    this.settle();
    run();
    this.correction.set(null);
    this.message.set("");
    this.select(this.selected());
  }
  undo() {
    this.step(() => this.scene.undo());
  }
  redo() {
    this.step(() => this.scene.redo());
  }
  use(tool: ToolId) {
    this.settle();
    this.tool.set(tool);
    this.select(null);
  }
  private select(id: number | null) {
    const shape = this.scene.get(id);
    this.selected.set(shape ? id : null);
    this.renderer.select(shape && boxOf(shape));
  }
  private at({ clientX, clientY }: PointerEvent, box: DOMRect): Point {
    const scale = paper.width / box.width;
    return { x: (clientX - box.left) * scale, y: (clientY - box.top) * scale };
  }
  down(event: PointerEvent) {
    if (event.button || !event.isPrimary) return;
    const canvas = this.top().nativeElement;
    canvas.setPointerCapture(event.pointerId);
    clearTimeout(this.timer);
    this.message.set("");
    this.drawing = true;
    this.handlers[this.tool()].down(
      this.at(event, canvas.getBoundingClientRect()),
    );
  }
  drag(event: PointerEvent) {
    if (!this.drawing) return;
    const box = this.top().nativeElement.getBoundingClientRect();
    // Pens report more often than the screen is painted.
    const events = event.getCoalescedEvents?.() ?? [];
    this.handlers[this.tool()].drag?.(
      (events.length ? events : [event]).map((e) => this.at(e, box)),
    );
  }
  up() {
    if (!this.drawing) return;
    this.drawing = false;
    this.handlers[this.tool()].up?.();
  }
  private drawn(id: number, points: Point[]) {
    if (!this.correcting()) return;
    this.pending.push({ id, points });
    this.timer = setTimeout(() => this.settle(), 700);
  }
  delete(id: number) {
    const before = this.scene.get(id);
    if (before) this.scene.commit([{ before }]);
    this.select(null);
    this.correction.set(null);
  }
  /** Corrects what was drawn since the last pause. */
  private settle() {
    clearTimeout(this.timer);
    const strokes = this.pending;
    this.pending = [];
    if (!strokes.length || !this.correcting()) return;
    for (const group of cluster(strokes)) {
      const lines = group.map(({ points }) => points);
      const ids = group.map(({ id }) => id);
      const original = ids.flatMap((id) => this.scene.get(id) ?? []);
      if (!original.length) continue;
      const box = original.map(boxOf);
      if (!box.some(({ width, height }) => Math.max(width, height) > 14))
        continue;
      const options = recognize(lines, this.enabled())
        .slice(0, 4)
        .filter(({ distance }) => distance < limit * 1.8);
      if (!options.length || options[0].distance >= limit) continue;
      // The figure takes the place of the first line in the order.
      const { id } = original[0];
      this.correction.set({
        id,
        strokes: lines,
        original,
        chosen: options[0].figure.id,
        options,
      });
      this.swap(original, [this.figureShape(id, original, options[0], lines)]);
    }
  }
  private swap(before: Shape[], after: Shape[]) {
    this.scene.commit([
      ...before.map((before) => ({ before })),
      ...after.map((after) => ({ after })),
    ]);
  }
  private figureShape(
    id: number,
    original: Shape[],
    found: Found,
    strokes: Point[][],
  ): Shape {
    const { color, width, fill } = original[0] as Extract<Shape, { d: string }>;
    return {
      id,
      d: corrected(found, strokes),
      color,
      width,
      fill,
      figure: found.figure.id,
    };
  }
  choose(option: Found) {
    const last = this.correction();
    if (!last) return;
    const now = this.scene.get(last.id);
    if (!now) return;
    this.swap(
      [now],
      [this.figureShape(last.id, last.original, option, last.strokes)],
    );
    this.correction.set({ ...last, chosen: option.figure.id });
  }
  revert() {
    const last = this.correction();
    const now = last && this.scene.get(last.id);
    if (now) this.swap([now], last.original);
    this.correction.set(null);
  }
  chosenName(correction: Correction) {
    return label(
      figures.find(({ id }) => id === correction.chosen)?.name ?? "",
    );
  }
  toggle(id: string) {
    this.enabled.update((all) => {
      const next = new Set(all);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
  of(group: Group) {
    return figures.filter((figure) => figure.group === group);
  }
  count(group: Group) {
    return this.of(group).filter(({ id }) => this.enabled().has(id)).length;
  }
  all(group: Group, on: boolean) {
    this.enabled.update((all) => {
      const next = new Set(all);
      for (const { id } of this.of(group)) on ? next.add(id) : next.delete(id);
      return next;
    });
  }
  insert(id: string) {
    const figure = figures.find((x) => x.id === id) as Figure;
    this.add({
      id: this.scene.nextId(),
      d: inserted(figure),
      color: this.color(),
      width: this.width(),
      fill: this.fill(),
      figure: id,
    });
    this.message.set($localize`Added ${label(figure.name)}:figure:`);
  }
  write(point: Point = { x: paper.width / 2, y: paper.height / 2 }) {
    const text = this.words().trim();
    if (!text) {
      this.message.set($localize`Type the text first, then choose its place.`);
      return;
    }
    const size = 24 + this.width() * 2;
    this.add({
      id: this.scene.nextId(),
      text,
      ...point,
      size,
      color: this.color(),
    });
  }
  /** What was just added is selected, so the keyboard can move it. */
  private add(shape: Shape) {
    this.settle();
    this.scene.commit([{ after: shape }]);
    if (this.tool() !== "text") {
      this.tool.set("select");
      this.top().nativeElement.focus();
    }
    this.select(shape.id);
  }
  nameOf(shape: Shape) {
    if ("text" in shape) return shape.text;
    const figure = figures.find(({ id }) => id === shape.figure);
    return figure ? label(figure.name) : $localize`Free drawing`;
  }
  key(event: KeyboardEvent) {
    if (this.tool() !== "select" || event.metaKey || event.ctrlKey) return;
    const { scene } = this;
    const shape = scene.get(this.selected());
    const turn = { PageDown: 1, PageUp: -1 }[event.key];
    if (turn) {
      const all = scene.all();
      const place = shape ? all.indexOf(shape) + turn : turn > 0 ? 0 : -1;
      this.select(all.at(place % all.length)?.id ?? null);
      return event.preventDefault();
    }
    if (!shape) return;
    const box = boxOf(shape);
    const step = event.shiftKey ? 1 : 10;
    const by = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[event.key];
    const grow = { "+": 1.1, "=": 1.1, "-": 1 / 1.1 }[event.key];
    if (event.key === "Delete" || event.key === "Backspace")
      this.delete(shape.id);
    else if (by || grow) {
      const to = by
        ? moved(box, by[0], by[1])
        : {
            ...box,
            width: box.width * grow!,
            height: box.height * grow!,
          };
      scene.commit([{ before: shape, after: resize(shape, box, to) }]);
      this.select(shape.id);
    } else return;
    event.preventDefault();
  }
  shortcut(event: KeyboardEvent) {
    const typing = (event.target as Element).matches("input, select, textarea");
    if (typing || !(event.metaKey || event.ctrlKey) || event.key !== "z")
      return;
    event.preventDefault();
    if (event.shiftKey) this.redo();
    else this.undo();
  }
  clear() {
    this.settle();
    this.scene.commit(this.scene.all().map((before) => ({ before })));
    this.correction.set(null);
    this.select(null);
  }
  /** Asks first when something would be lost. */
  leaving = signal(false);
  close() {
    if (this.canUndo() && !this.leaving()) return this.leaving.set(true);
    this.forget();
    this.closed.emit();
  }
  private forget() {
    this.ready = false;
    clearTimeout(this.keeping);
    this.keeping = undefined;
    try {
      sessionStorage.removeItem(this.draft);
    } catch {}
  }
  async save(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    this.settle();
    const title = this.title().trim();
    if (!this.scene.size || !title) {
      this.problem.set(
        title
          ? $localize`Draw something first.`
          : $localize`Enter a name to save the illustration.`,
      );
      return;
    }
    const bytes = new TextEncoder().encode(toSvg(this.scene.all(), title));
    if (bytes.length > maxAssetSize) {
      this.problem.set(
        $localize`This illustration is larger than 2 MiB. Remove some free drawings.`,
      );
      return;
    }
    this.busy.set(true);
    const file = {
      name: title.replace(/[/\\:*?"<>|]/g, "-").slice(0, 200) + ".svg",
      type: "image/svg+xml" as const,
      content: await toBase64(bytes),
    };
    const asset = this.asset();
    const problem = asset
      ? await this.store.change<Item["file"]>(
          asset.id,
          (item) => item.file,
          (item, value) => {
            item.file = value;
            item.title = title;
          },
          file,
        )
      : await this.store.create({
          kind: "Asset",
          parent: this.project().id,
          title,
          data: {
            ...this.diagram(),
            Origin: "Illustration Designer",
            ...(this.license() ? { License: this.license() } : {}),
          },
          file,
        });
    this.busy.set(false);
    this.problem.set(problem);
    if (problem) return;
    this.forget();
    this.saved.emit(title);
  }
}
