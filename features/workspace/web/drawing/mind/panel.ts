import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import type { Item } from "../../../../../packages/shared";
import {
  lineShapes,
  symbols,
  topicShapes,
  type SymbolId,
  type Topic,
} from "../../../../../packages/shared/mind";
import { label } from "../../labels";
import { Person } from "../../person";
import { splitTags, Tags } from "../../tags";
import { Workspace } from "../../workspace";
import { addressOf } from "../address";
import { AlignFields } from "../align";
import { fonts } from "../fonts";
import { IconPanel } from "../icon-panel";
import { Icon, Swatches, type Swatch } from "../parts";
import { Structures } from "./create";
import { layoutOf } from "./layout";
import { themeOf, themes } from "./looks";
import {
  lineNames,
  sampleOf,
  shapeNames,
  symbolArt,
  symbolNames,
  themeNames,
} from "./names";
import { outline } from "./node";
import { MindOutline } from "./outline";
import type { Mind, MindSession } from "./session";

export type MindState = {
  piece: Mind;
  topics: ReadonlySet<number>;
  chosen: Topic[];
  one?: Topic;
  part?: MindSession["part"];
  neighbours: boolean;
  joining: boolean;
};
export type Export = "xmind" | "md" | "opml" | "txt" | "copy";

/** Everything about the selected map: the chosen topic, the look, the outline. */
@Component({
  selector: "lit-mind-panel",
  imports: [
    AlignFields,
    Icon,
    IconPanel,
    MindOutline,
    Person,
    Structures,
    Swatches,
    Tags,
  ],
  templateUrl: "./panel.html",
})
export class MindPanel {
  private store = inject(Workspace);
  session = input.required<MindSession>();
  state = input.required<MindState>();
  project = input.required<string>();
  colors = input.required<Swatch[]>();
  images = input.required<Item[]>();
  tab = input.required<"topic" | "map" | "outline">();
  tabbed = output<"topic" | "map" | "outline">();
  export = output<Export>();
  present = output();
  picture = output<string | undefined>();
  connect = output<Item | undefined>();
  ticket = output();
  back = output();
  busy = input(false);

  tabs = [
    { id: "topic" as const, name: $localize`Topic` },
    { id: "map" as const, name: $localize`Map` },
    { id: "outline" as const, name: $localize`Outline` },
  ];
  label = label;
  groups = [
    { name: $localize`Priority`, ids: symbols.priority },
    { name: $localize`Flags`, ids: symbols.flag },
    { name: $localize`Stars`, ids: symbols.star },
    { name: $localize`Moods`, ids: symbols.mood },
    { name: $localize`Signs`, ids: symbols.sign },
  ] as { name: string; ids: readonly SymbolId[] }[];
  symbolNames = symbolNames;
  art = symbolArt;
  shapes = topicShapes.map((id) => ({
    id,
    name: shapeNames[id],
    // Without a frame a letter shows where the words are.
    d:
      { none: "M0 9H8M24 9H32", line: "M0 18H32" }[id as "none"]?.concat(
        "M12 14L16 4L20 14M13.4 10.5H18.6",
      ) ?? outline(id, 32, 18),
  }));
  lines = lineShapes.map((id) => ({ id, name: lineNames[id] }));
  themes = themes.map(({ id }) => ({ id, name: themeNames[id] }));
  sample = sampleOf;
  fonts = fonts;
  sizes = [
    { value: undefined, name: $localize`Usual` },
    { value: 12, name: $localize`Small` },
    { value: 18, name: $localize`Medium` },
    { value: 26, name: $localize`Large` },
    { value: 40, name: $localize`Huge` },
  ];
  steps = [0, 25, 50, 75, 100];
  exports: { id: Export; name: string }[] = [
    { id: "xmind", name: $localize`XMind file` },
    { id: "md", name: $localize`Markdown` },
    { id: "opml", name: $localize`OPML` },
    { id: "txt", name: $localize`Text` },
    { id: "copy", name: $localize`Copy as text` },
  ];
  noColor = $localize`Color of the branch`;
  noFill = $localize`Usual fill`;
  webProblem = signal("");
  /** The open parts. Others are not built, and they stay open for the next topic. */
  shown = signal<ReadonlySet<string>>(new Set());
  toggle(part: string, { target }: Event) {
    const { open } = target as HTMLDetailsElement;
    if (this.shown().has(part) === open) return;
    const next = new Set(this.shown());
    if (open) next.add(part);
    else next.delete(part);
    this.shown.set(next);
  }
  query = signal("");
  /** What all chosen topics have in common. */
  common = computed(() => {
    const { chosen } = this.state();
    const [first] = chosen;
    const same = <K extends keyof Topic>(key: K) =>
      first && chosen.every((x) => x[key] === first[key])
        ? first[key]
        : undefined;
    return {
      shape: same("shape"),
      fill: same("fill"),
      color: same("color"),
      letterColor: same("letterColor"),
      size: same("size"),
      align: same("align"),
      vertical: same("vertical"),
      structure: same("structure"),
    };
  });
  private first = computed(() => {
    const { piece, chosen } = this.state();
    return layoutOf(piece).nodes.get(chosen[0]?.id ?? 0);
  });
  /** How the first chosen topic looks now, with what its theme gives it. */
  look = computed(() => this.first()?.style);
  /** Cells of a table are often higher than their words. */
  roomy = computed(() => {
    const node = this.first();
    return !!node && node.height > node.content.height + 1;
  });
  /** Only topics without a fill can stand on their line. */
  bare = computed(
    () => themeOf(this.state().piece.theme).levels[2].fill === "bare",
  );
  has(id: SymbolId) {
    const { chosen } = this.state();
    return chosen.length > 0 && chosen.every((x) => x.symbols?.includes(id));
  }
  set(values: Partial<Topic>) {
    this.session().set(values);
  }
  /** Fields are saved when they are left, so each is one step. */
  words(key: "note" | "remark", text: string) {
    const { one } = this.state();
    if (one && text !== (one[key] ?? "")) this.set({ [key]: text });
  }
  setLabels(text = "") {
    const labels = [...new Set(splitTags(text).map((x) => x.slice(0, 60)))];
    this.set({ labels: labels.slice(0, 12) });
  }
  setWeb(text: string) {
    const href = addressOf(text);
    const wrong = !!text.trim() && !href;
    this.webProblem.set(
      wrong ? $localize`Enter a web address such as https://example.com.` : "",
    );
    const { one } = this.state();
    if (!wrong && one && one.href !== href) this.set({ href });
  }
  day(key: "from" | "to", text: string) {
    const { one } = this.state();
    if (one && text !== (one[key] ?? ""))
      this.set({ [key]: text || undefined });
  }
  private naming?: ReturnType<typeof setTimeout>;
  /** Waits for a pause, because names are typed letter by letter. */
  assign(assignee: string) {
    clearTimeout(this.naming);
    const { one } = this.state();
    if (!one || assignee === (one.assignee ?? "")) return;
    this.naming = setTimeout(() => {
      if (this.session().one?.id === one.id)
        this.set({ assignee: assignee.trim() });
    }, 400);
  }
  record = computed(() => {
    const id = this.state().one?.record;
    return id ? this.store.items().find((x) => x.id === id) : undefined;
  });
  found = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.store
      .items()
      .filter(
        ({ kind, parent, title }) =>
          (kind === "Ticket" || kind === "Feature") &&
          parent === this.project() &&
          title.toLowerCase().includes(query),
      )
      .slice(0, 30);
  });
}
