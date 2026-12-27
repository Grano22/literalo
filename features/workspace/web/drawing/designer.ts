import {
  afterEveryRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
  model,
  OnDestroy,
  OnInit,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { maxAssetSize, type Item } from "../../../../packages/shared";
import type { Label } from "../../../../packages/shared/board";
import { textsOf, wordsOfTable } from "../../../../packages/shared/table";
import { DiagramFields } from "../assets/diagram";
import { License } from "../assets/license";
import { fileAddress } from "../assets/preview";
import { Staging, toBase64 } from "../assets/staging";
import { Slides } from "../documents/slides";
import { label } from "../labels";
import { toPath } from "../route";
import { Workspace } from "../workspace";
import { addressOf } from "./address";
import { sharedWords, type By } from "./arrange";
import { BulkNotes, type Bulk } from "./bulk";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { captionOf, type Caption } from "./caption";
import { CaptionFields } from "./caption-fields";
import { CardForm } from "./card-form";
import { CardPanel } from "./card-panel";
import {
  cardOf,
  cardUi,
  cardWords,
  only,
  timeOf,
  type Card,
  type CardKind,
} from "./cards";
import type { Part } from "./catalog";
import { ClusterFields, type Clustering } from "./cluster-fields";
import { Editor, type Edge, type Letters, type Look } from "./editor";
import { EmojiFields } from "./emoji-fields";
import {
  figureOf,
  figures,
  groups,
  more,
  type Figure,
  type Group,
} from "./figures";
import { fontRules, type Used } from "./fonts";
import { formatOf, formats } from "./formats";
import { IconPanel, partType } from "./icon-panel";
import { loadIcon } from "./icons";
import { ImagePanel, imageType } from "./image-panel";
import {
  densityOf,
  imagesIn,
  loadImage,
  prepare,
  shrunk,
  sizeOf,
} from "./images";
import { LabelFields } from "./label-fields";
import { LetterFields } from "./letters";
import { MindCreate } from "./mind/create";
import { MindDesk } from "./mind/desk";
import { isMindFile } from "./mind/files";
import { layoutOf } from "./mind/layout";
import { mapOf, type Template } from "./mind/names";
import { mindWords } from "./mind/node";
import { MindPanel } from "./mind/panel";
import { fieldFace } from "./mind/session";
import { Minimap } from "./minimap";
import { Figures, Icon, Swatches, type IconName } from "./parts";
import { boundsOf, cornersOf } from "./path";
import {
  isPicture,
  lettersAt,
  spaceOf,
  toWorld,
  type Of,
  type Piece,
} from "./pieces";
import { listen } from "./pointer";
import { Reactions, type Chosen } from "./reactions";
import type { Found } from "./recognize";
import { fromSvg, read, toSvg, type Board } from "./svg";
import { TableCreate, tableFrom, type NewTable } from "./table/create";
import { isTable, readTable, toMarkdown, toTabs } from "./table/files";
import { fontsOf, settled, tableText } from "./table/layout";
import { TableText } from "./table/text-fields";
import type { MergeProblem } from "./table/change";
import { TablePanel } from "./table/panel";
import { PaperTools, type PaperMenu } from "./paper-tools";
import { keyOf, lockedPage } from "./papers";
import { PresentPanel, type Showing } from "./present-panel";
import { Presenter } from "./presenter";
import { Reader } from "./reader";
import { Unlock } from "./unlock";
import {
  frameSteps,
  inside,
  mapSteps,
  objectSteps,
  slidesOf,
  usualOf,
  type Step,
} from "./steps";
import type { TableSession } from "./table/session";
import { TableTools, type TableMenu } from "./table/tools";
import {
  type Drawn,
  faceOf,
  lineHeight,
  textWidth,
  type Align,
  type Face,
} from "./text";
import type { ToolId } from "./tools";
import { components, heightOf, isComponent } from "./ui";
import { uiStyles } from "./ui-painter";
import { UiPanel, uiTexts, uiType } from "./ui-panel";

const remembered = "literalo-figures";
const looks = "literalo-board";
const clip = "application/x-literalo";
const topicClip = "application/x-literalo-topics";
/** These are not placed by a tool, they only have a panel. */
const shelves = ["mind", "table", "image", "ui"] as const;
type Shelf = (typeof shelves)[number];
type Choice = ToolId | Shelf;
const isShelf = (choice: Choice): choice is Shelf =>
  (shelves as readonly string[]).includes(choice);
/** All labels of some pieces, each once. */
const labelsOf = (pieces: Piece[]) => [
  ...new Map(
    pieces
      .flatMap((x) => (x.type !== "link" && x.labels) || [])
      .map((x) => [x.text, x]),
  ).values(),
];
const preset = figures.filter((x) => x.group === "Shapes").map((x) => x.id);
type Menu =
  | "figure"
  | "color"
  | "fill"
  | "line"
  | "border"
  | "web"
  | "size"
  | "align"
  | "cluster"
  | "label"
  | "react"
  | "caption"
  | TableMenu
  | PaperMenu
  | "present"
  | "steps"
  | "grid"
  | "details"
  | "help";

type Paper = { asset: string; width: number; height: number; pages: number };

@Component({
  selector: "lit-designer",
  imports: [
    BulkNotes,
    CaptionFields,
    CardForm,
    CardPanel,
    ClusterFields,
    DiagramFields,
    EmojiFields,
    Figures,
    Icon,
    IconPanel,
    ImagePanel,
    LabelFields,
    LetterFields,
    License,
    MindCreate,
    MindPanel,
    PaperTools,
    PresentPanel,
    Reader,
    Unlock,
    Slides,
    Swatches,
    TableCreate,
    TablePanel,
    TableText,
    TableTools,
    UiPanel,
  ],
  templateUrl: "./designer.html",
  host: {
    "(keydown)": "key($event)",
    "(keyup)": "released($event)",
    "(document:copy)": "copy($event)",
    "(document:cut)": "copy($event, true)",
    "(document:paste)": "paste($event)",
    "(document:fullscreenchange)": "screenChanged()",
    "(window:pagehide)": "keep()",
  },
})
export class Designer implements OnInit, OnDestroy {
  private store = inject(Workspace);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  project = input.required<Item>();
  /** The illustration to change. Without it a new one is drawn. */
  asset = input<Item>();
  /** The diagram to draw, as chosen before. */
  diagram = model<Item["data"]>({});
  saved = output<string>();
  closed = output();

  label = label;
  figures = figures;
  groups = groups;
  more = more;
  formats = formats;
  tools: { id: Choice; name: string; icon: IconName; key: string }[] = [
    { id: "select", name: $localize`Select`, icon: "select", key: "V" },
    { id: "hand", name: $localize`Move the view`, icon: "hand", key: "H" },
    { id: "pen", name: $localize`Pen`, icon: "pen", key: "P" },
    { id: "shape", name: $localize`Shape`, icon: "shape", key: "S" },
    { id: "link", name: $localize`Connector`, icon: "link", key: "L" },
    { id: "note", name: $localize`Sticky note`, icon: "note", key: "N" },
    { id: "card", name: $localize`Card`, icon: "card", key: "C" },
    { id: "mind", name: $localize`Mind map`, icon: "mind", key: "B" },
    { id: "table", name: $localize`Table`, icon: "table", key: "D" },
    {
      id: "icon",
      name: $localize`Icons and components`,
      icon: "icon",
      key: "I",
    },
    { id: "image", name: $localize`Images and PDF`, icon: "image", key: "M" },
    {
      id: "ui",
      name: $localize`Interface components`,
      icon: "ui",
      key: "U",
    },
    { id: "text", name: $localize`Text`, icon: "text", key: "T" },
    { id: "frame", name: $localize`Frame`, icon: "frame", key: "F" },
    { id: "eraser", name: $localize`Eraser`, icon: "eraser", key: "E" },
  ];
  widths = [
    { value: 1.5, name: $localize`Fine` },
    { value: 3, name: $localize`Thin` },
    { value: 6, name: $localize`Medium` },
    { value: 12, name: $localize`Thick` },
  ];
  dashes = [
    { value: undefined, name: $localize`Solid` },
    { value: "dashed" as const, name: $localize`Dashed` },
    { value: "dotted" as const, name: $localize`Dotted` },
  ];
  routes: { value: "straight" | "curved" | "elbow"; name: string }[] = [
    { value: "elbow", name: $localize`Right angles` },
    { value: "curved", name: $localize`Curved` },
    { value: "straight", name: $localize`Straight` },
  ];
  grids = [
    { value: "dots", name: $localize`Dots` },
    { value: "lines", name: $localize`Lines` },
    { value: "none", name: $localize`No grid` },
  ];
  edges: { edge: Edge; name: string }[] = [
    { edge: "left", name: $localize`Align left` },
    { edge: "center", name: $localize`Align centers` },
    { edge: "right", name: $localize`Align right` },
    { edge: "top", name: $localize`Align top` },
    { edge: "middle", name: $localize`Align middles` },
    { edge: "bottom", name: $localize`Align bottom` },
  ];
  notes = [
    { value: "#fff1a1", name: $localize`Yellow` },
    { value: "#ffd8a8", name: $localize`Orange` },
    { value: "#ffc9d6", name: $localize`Pink` },
    { value: "#dccfff", name: $localize`Purple` },
    { value: "#bfe0ff", name: $localize`Blue` },
    { value: "#b7ecd7", name: $localize`Green` },
    { value: "#e4eae7", name: $localize`Gray` },
  ];
  private own = [
    { value: "#17302a", name: $localize`Ink` },
    { value: "#087568", name: $localize`Green` },
    { value: "#1f5fbf", name: $localize`Blue` },
    { value: "#6b46b8", name: $localize`Purple` },
    { value: "#b3263f", name: $localize`Red` },
    { value: "#c65d00", name: $localize`Orange` },
    { value: "#e2b100", name: $localize`Yellow` },
    { value: "#6b7f79", name: $localize`Gray` },
    { value: "#ffffff", name: $localize`White` },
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
  noFill = $localize`No fill`;
  /** Light colors keep text readable, so they come first. */
  fills = computed(() => [
    ...this.notes.map((x) => ({
      ...x,
      name: $localize`Light ${x.name}:color:`,
    })),
    ...this.colors(),
  ]);
  /** What the keys do while topics of a map are chosen. */
  mindShortcuts: [string, string][] = [
    ["Tab, Insert", $localize`Topic below`],
    ["Enter, ⇧ Enter", $localize`Topic beside, before`],
    ["⌘/Ctrl Enter", $localize`Topic in between, above`],
    ["A–Z", $localize`Replace the words`],
    ["F2", $localize`Change the words, ⇧ Enter begins a line`],
    ["← ↑ → ↓", $localize`Go to other topics, with ⇧ add them`],
    ["⌥/Alt ↑ ↓ ← →", $localize`Change the order or the level`],
    ["⌘/Ctrl /", $localize`Fold or unfold`],
    ["⌘/Ctrl Delete", $localize`Delete only the topic, keep those below`],
    ["Escape", $localize`Leave the topic, then the map`],
  ];
  /** The same for the cells of a table. */
  tableShortcuts: [string, string][] = [
    ["Enter, F2", $localize`Change the words, ⇧ Enter begins a line`],
    ["A–Z", $localize`Replace the words`],
    ["Tab, ⇧ Tab", $localize`Next cell, cell before`],
    ["← ↑ → ↓", $localize`Go to other cells, with ⇧ add them`],
    ["⌘/Ctrl Enter", $localize`Row below, with ⇧ above`],
    ["⌥/Alt ← ↑ → ↓", $localize`Move rows and columns`],
    ["⌘/Ctrl Delete", $localize`Delete rows or columns`],
    ["⌥/Alt M", $localize`Merge cells, or split them again`],
    ["⌘/Ctrl B, I, U", $localize`Bold, italic, underlined`],
    ["Escape", $localize`Leave the cell, then the table`],
  ];
  shortcuts: [string, string][] = [
    ["⌘/Ctrl Z, ⇧ Z", $localize`Undo, redo`],
    ["⌘/Ctrl C, X, V, D", $localize`Copy, cut, paste, duplicate`],
    ["⌘/Ctrl A", $localize`Select everything`],
    ["⌘/Ctrl G, ⇧ G", $localize`Group, ungroup`],
    ["Page Up, Page Down", $localize`Step through objects, with ⇧ add them`],
    ["← ↑ → ↓", $localize`Move, with ⇧ in small steps, or move the view`],
    ["+, −", $localize`Resize the selection`],
    [", .", $localize`Turn the selection`],
    ["[, ]", $localize`To the back, to the front`],
    ["Enter", $localize`Write in the object`],
    ["⇧ Enter", $localize`Take the next note from a stack`],
    ["Delete", $localize`Delete`],
    ["Space", $localize`Hold and drag to move the view`],
    ["⌘/Ctrl +, −, 0", $localize`Zoom in, out, 100%`],
    ["⇧ 1, ⇧ 2", $localize`Fit everything, fit the selection`],
    ["⌥/Alt", $localize`Drag a copy`],
    ["⌘/Ctrl", $localize`Drag without snapping`],
  ];

  private editor!: Editor;
  desk!: MindDesk;
  mindTab = signal<"topic" | "map" | "outline">("topic");
  private minimap!: Minimap;
  private input!: ReturnType<typeof listen>;
  /** Counts the changes of the editor, which itself knows no signals. */
  private revision = signal(0);
  ui = computed(() => {
    this.revision();
    return this.describe();
  });
  menu = signal<Menu | null>(null);
  /** The options of the current tool. */
  panel = signal(true);
  /** These stay at hand, because most drawings need several. */
  library = signal<"icon" | Shelf | null>(null);
  options = computed(() => {
    const { tool } = this.ui();
    return (tool === "select" && this.library()) || tool;
  });
  recognizing = signal(false);
  grid = signal("dots");
  snapping = signal(false);
  correcting = signal(true);
  enabled = signal<ReadonlySet<string>>(new Set(preset));
  title = signal("");
  license = signal("Own work");
  problem = signal("");
  message = signal("");
  busy = signal(false);
  private stage = viewChild.required<ElementRef<HTMLElement>>("stage");
  private base = viewChild.required<ElementRef<HTMLCanvasElement>>("base");
  private top = viewChild.required<ElementRef<HTMLCanvasElement>>("top");
  private map = viewChild.required<ElementRef<HTMLCanvasElement>>("map");
  private context = viewChild<ElementRef<HTMLElement>>("context");
  /** The width of the toolbar at the selection, which must not leave the board. */
  private wide = signal(520);
  private field = viewChild<ElementRef<HTMLTextAreaElement>>("field");
  /** The first field of a menu, which takes the focus. */
  private first = viewChild<ElementRef<HTMLInputElement>>("first");
  private resized = new ResizeObserver(() => this.fit());
  private keeping?: ReturnType<typeof setTimeout>;
  private ready = false;
  private reactions = new Reactions({
    known: () => this.record()?.reactions ?? [],
    me: this.store.me,
    send: (change) => this.store.react(this.record()?.id ?? "", change),
    changed: () => {
      this.editor.scene.react(this.reactions.all());
      this.keepSoon();
    },
    failed: (problem) => this.problem.set(problem),
  });
  /** The board as it is saved now. A new one has no record yet. */
  private record = computed(() => {
    const id = this.asset()?.id ?? this.made();
    return this.store.items().find((x) => x.id === id);
  });
  /** The ID of a new board, once it is saved. */
  private made = signal("");
  private get waiting() {
    return "literalo-reactions-" + (this.asset()?.id ?? this.project().id);
  }
  private get draft() {
    return "literalo-drawing-" + (this.asset()?.id ?? this.project().id);
  }
  private locale = inject(LOCALE_ID);
  constructor() {
    Object.assign(cardWords, {
      custom: $localize`Card`,
      feature: $localize`Feature`,
      task: $localize`Task`,
      story: $localize`Story`,
      untitled: $localize`Untitled`,
      assignee: $localize`Assignee`,
      owner: $localize`Owner`,
      since: (day: string) => $localize`From ${day}:day:`,
      until: (day: string) => $localize`Until ${day}:day:`,
      label,
      locale: this.locale,
    } satisfies typeof cardWords);
    mindWords.time = (from, to) => timeOf({ from, to });
    // Cards show what their tickets and features say now.
    effect(() => {
      this.store.items();
      void this.followRecords();
      this.desk?.follow();
      this.editor.scene.react(this.reactions.all());
      this.revision.update((n) => n + 1);
    });
    try {
      const { on, ids } = JSON.parse(localStorage.getItem(remembered)!);
      this.correcting.set(on !== false);
      this.enabled.set(
        new Set(figures.map((x) => x.id).filter((id) => ids.includes(id))),
      );
    } catch {}
    try {
      const { grid, snapping } = JSON.parse(localStorage.getItem(looks)!);
      if (this.grids.some((x) => x.value === grid)) this.grid.set(grid);
      this.snapping.set(snapping === true);
    } catch {}
    effect(() => {
      this.editor.scene.author = this.store.me()?.name.slice(0, 120) ?? "";
    });
    effect(() => {
      const figures = { on: this.correcting(), ids: [...this.enabled()] };
      const look = { grid: this.grid(), snapping: this.snapping() };
      this.editor.correcting = figures.on;
      this.editor.enabled = this.enabled();
      this.editor.snapping = look.snapping;
      try {
        localStorage.setItem(remembered, JSON.stringify(figures));
        localStorage.setItem(looks, JSON.stringify(look));
      } catch {}
    });
    effect(() => {
      const open = this.panel() && this.library() === "mind";
      const { view } = this.editor;
      view.covered = open && view.width > 900 ? 378 : 0;
    });
    // A button that disappears takes the focus along, and the keys with it.
    afterEveryRender(() => {
      if (document.activeElement === document.body) this.focus();
      const { offsetWidth } = this.context()?.nativeElement ?? {};
      if (offsetWidth) this.wide.set(offsetWidth);
    });
    effect(() => {
      const first = this.first()?.nativeElement;
      first?.focus();
      first?.select();
    });
    effect(() => {
      const field = this.field()?.nativeElement;
      field?.focus();
      const { session } = this.editor;
      // What was typed on a topic stays, and more letters follow it.
      if (session?.writing && session.begun) field?.setSelectionRange(1e6, 1e6);
      else field?.select();
    });
  }
  async ngOnInit() {
    const top = this.top().nativeElement;
    const editor = new Editor(this.base().nativeElement, top);
    this.editor = editor;
    this.minimap = new Minimap(this.map().nativeElement, editor);
    this.input = listen(top, editor);
    editor.table.refused = (problem) => {
      this.message.set(this.whyNotMerged(problem));
      this.refusal = editor.table.range;
    };
    this.desk = new MindDesk(editor, {
      // On a phone the panel would cover the new map.
      added: () => {
        if (editor.view.width < 700) this.panel.set(false);
        this.focus();
      },
      store: this.store,
      project: this.project,
      pictureOf: this.pictureOf,
      say: (message) => this.message.set(message),
    });
    this.presenter = new Presenter(editor, () => this.presented());
    editor.mind.names = {
      topic: $localize`New topic`,
      sum: $localize`Summary`,
      loose: $localize`Loose topic`,
    };
    editor.mind.renamed = (topic) => void this.desk.rename(topic);
    editor.mind.signed = (topic, kind) => {
      if (kind === "link" && topic.href)
        window.open(topic.href, "_blank", "noopener,noreferrer");
      else if (kind === "record") {
        const page = this.pageOf(topic);
        if (page) window.open(page, "_blank", "noopener");
      } else this.openMind("topic");
    };
    const { scene } = editor;
    const repaint = scene.changed;
    scene.changed = (areas) => {
      repaint(areas);
      this.keepSoon();
    };
    editor.style.part.name = label("Server");
    editor.renderer.addressOf = (asset) => this.pictureOf(asset)?.address;
    editor.renderer.live = this.live;
    editor.react = (id, emoji) => this.reactions.toggle([id], emoji);
    editor.opened = ({ id }) => this.card.set(id);
    const { papers } = editor.renderer;
    papers.addressOf = this.fileOf;
    papers.sealing = (asset) => {
      this.sealed.set(new Set(papers.sealed));
      // There is no toolbar to ask for it in a presentation.
      if (papers.sealed.has(asset) && this.presenter.steps())
        void this.unlock(asset);
    };
    editor.reads = (piece) => this.read(piece);
    editor.follow = ({ id }) => {
      const piece = scene.get(id);
      const address = piece && "href" in piece && piece.href;
      if (address) window.open(address, "_blank", "noopener,noreferrer");
    };
    editor.titled = (count) => $localize`Frame ${count}:count:`;
    editor.corrected = (name) =>
      this.message.set(
        name
          ? $localize`Corrected to ${label(name)}:figure:`
          : $localize`Your drawing stays. Choose a figure to change it.`,
      );
    let chosen = editor.selection;
    editor.changed = () => {
      if (this.refusal && this.refusal !== editor.table.range) {
        this.refusal = undefined;
        this.message.set("");
      }
      this.follow();
      this.minimap.update();
      this.input.cursor();
      if (editor.selection !== chosen) {
        const before = chosen;
        chosen = editor.selection;
        // Some menus take several choices, so they stay with the same pieces.
        const same =
          before.size === chosen.size &&
          [...chosen].every((x) => before.has(x));
        const stays =
          this.menu() === "details" ||
          (same &&
            [
              ...["size", "border", "align", "label", "react", "caption"],
              ...["row", "column", "cell", "text", "contents"],
            ].includes(this.menu() ?? ""));
        if (!stays) this.menu.set(null);
      }
      this.revision.update((n) => n + 1);
    };
    this.fit();
    this.resized.observe(this.stage().nativeElement);
    if (this.stage().nativeElement.clientWidth < 700) this.panel.set(false);
    // A diagram has a usual size. Other pictures get one only by choice.
    if (this.diagram()["Diagram type"]) editor.setFormat(formatOf("Diagram"));
    const asset = this.asset();
    if (asset) {
      this.title.set(asset.title);
      const text = await fetch(fileAddress(asset))
        .then((response) => (response.ok ? response.text() : ""))
        .catch(() => "");
      const board = fromSvg(text);
      this.brought = imagesIn(text);
      if (!board) {
        this.problem.set(
          $localize`This picture cannot be edited here. Only illustrations drawn in Literalo can.`,
        );
        return;
      }
      this.unfold(board);
      this.reactions.saved = new Set(board.pieces.map(({ id }) => id));
      editor.use("select");
    }
    try {
      // Others see what was saved, not what somebody still works on.
      const kept = !this.showing() && sessionStorage.getItem(this.draft);
      if (kept) {
        const board = read(JSON.parse(kept));
        this.unfold(board);
        this.unsaved = true;
        if (board.pieces.length) editor.use("select");
        this.message.set($localize`Your unsaved drawing is back.`);
      }
      const waiting = JSON.parse(sessionStorage.getItem(this.waiting) ?? "[]");
      if (Array.isArray(waiting)) this.reactions.waiting = waiting;
      this.editor.scene.react(this.reactions.all());
    } catch {}
    // Only now the page around the board has its size.
    await new Promise(requestAnimationFrame);
    this.fit();
    editor.fit();
    if (this.showing()) {
      this.present(usualOf(editor.scene.all()));
      if (!this.presenter.steps()) this.closed.emit();
      return;
    }
    this.ready = true;
  }
  private unfold({ pieces, format, region }: Board) {
    // Fonts of this computer may need other rows than where it was saved.
    const known = pieces.map((x) => (x.type === "table" ? settled(x) : x));
    this.editor.scene.load(known);
    this.editor.format = format;
    if (region) this.editor.region = region;
    void this.followRecords();
    this.desk.follow();
  }
  ngOnDestroy() {
    this.keep();
    this.resized.disconnect();
    this.input.stop();
    this.presenter.stop();
    this.shrink();
    this.minimap.stop();
    this.editor.stop();
  }
  private fit() {
    const { clientWidth, clientHeight } = this.stage().nativeElement;
    if (!clientWidth) return;
    const ratio = Math.min(devicePixelRatio, 2);
    this.editor.renderer.resize(clientWidth, clientHeight, ratio);
    // The board fills the window while it is presented.
    this.presenter?.look(false);
  }
  /** The grid is a background that follows the view. */
  private follow() {
    const { view, step } = this.editor;
    let size = step * view.scale;
    while (size < 13) size *= 2;
    const { style } = this.stage().nativeElement;
    style.backgroundSize = `${size}px ${size}px`;
    // Half a step, because a dot sits in the middle of its tile.
    const at = (place: number) => -place * view.scale - size / 2;
    style.backgroundPosition = `${at(view.x)}px ${at(view.y)}px`;
  }

  /** Everything the page shows about the editor. */
  private describe() {
    const { editor } = this;
    const { scene, view, tool, style, pieces, busy } = editor;
    const of = <T extends Piece["type"]>(...types: T[]) =>
      pieces.some((x) => (types as string[]).includes(x.type));
    const find = <K extends string>(key: K) => {
      const piece = pieces.find((x) => key in x) as
        Record<K, unknown> | undefined;
      return piece?.[key];
    };
    const [one] = pieces;
    const single = pieces.length === 1;
    const units = pieces.length > 1 ? editor.units().length : 1;
    const locked = pieces.some((x) => x.locked);
    const { mind } = editor;
    const inner = mind.outlines();
    const corners = inner.length
      ? inner.flatMap(cornersOf)
      : editor.frame()?.corners;
    const box = corners && boundsOf(corners.map(view.toScreen));
    // The bars of a table are around it.
    if (box && single && one.type === "table") {
      box.y -= 24;
      box.height += 48;
    }
    // The names of clusters stay visible above their objects.
    if (box && pieces.length > 1)
      for (const { cluster, x, y } of editor.frames) {
        const by = box.y - view.toScreen({ x, y }).y;
        if (!cluster || by < 0 || by > 60) continue;
        box.y -= by + 24;
        box.height += by + 24;
      }
    // So do captions above their pictures.
    if (box && one && single && isPicture(one)) {
      const caption = one.above && captionOf(one, scene.geometry(one.id));
      const by = caption ? -caption.y * view.scale : 0;
      box.y -= by;
      box.height += by;
    }
    const correctable = editor.correctable;
    const shown = new Set(
      correctable.map((x) => (x.type === "shape" ? x.figure : "link")),
    );
    return {
      tool,
      style,
      size: scene.size,
      zoom: Math.round(view.scale * 100),
      canUndo: scene.canUndo,
      canRedo: scene.canRedo,
      format: editor.format,
      frames: editor.frames,
      count: pieces.length,
      ids: pieces.map(({ id }) => id).join(),
      chosen: this.chosen(pieces),
      locked,
      grouped: pieces.some((x) => x.group),
      /** Only one group is chosen, with nothing beside it. */
      whole: !!one?.group && pieces.every((x) => x.group === one.group),
      units,
      // Topics of a map have labels of their own.
      labelled: pieces.some((x) => x.type !== "link" && x.type !== "mind"),
      labels: labelsOf(pieces),
      authors: [
        ...new Set(
          pieces.flatMap((x) => (x.type !== "link" && x.author) || []),
        ),
      ],
      reactions: this.reactionsOf(pieces),
      signed: pieces.every((x) => x.type === "link" || x.signed),
      writable: single && !locked,
      noted: of("note", "pad") && !of("shape", "card"),
      emptied: of("shape"),
      bordered: of("note", "card", "table"),
      card: single && one.type === "card",
      mind: mind.piece && {
        piece: mind.piece,
        topics: mind.topics,
        chosen: mind.chosen,
        one: mind.one,
        part: mind.part,
        neighbours: mind.neighbours,
        joining: !!mind.joining,
        // The center has no siblings and cannot be folded.
        center: mind.one === mind.piece.topics[0],
        folded: mind.chosen.some((x) => x.folded),
      },
      /** Something inside is chosen, so the whole object is not meant. */
      inner:
        editor.table.within ||
        mind.chosen.length > 0 ||
        mind.part !== undefined,
      table:
        single && one.type === "table"
          ? { piece: one, within: editor.table.within, area: editor.table.area }
          : undefined,
      paper: single && one.type === "pdf" ? one : undefined,
      linkable:
        single &&
        one.type !== "table" &&
        one.type !== "link" &&
        one.type !== "frame" &&
        one.type !== "mind" &&
        one.type !== "pad",
      href: single && "href" in one ? one.href : undefined,
      page: single && one.type === "card" ? this.pageOf(one) : undefined,
      auto: !of("shape", "text"),
      stack: single && one.type === "pad" ? one : undefined,
      lined: of("shape", "link"),
      // Logos have their own colors.
      colored: pieces.some(
        (x) =>
          x.type === "shape" ||
          x.type === "link" ||
          x.type === "text" ||
          x.type === "ui" ||
          (x.type === "icon" && !x.icon.startsWith("logos:")),
      ),
      filled: of("shape", "note", "pad", "card"),
      worded: of(
        ...(["shape", "text", "note", "pad", "icon", "image"] as const),
        ...(["pdf", "table"] as const),
      ),
      boxed: pieces.every((x) =>
        ["shape", "note", "pad", "table"].includes(x.type),
      ),
      letters: {
        font: find("font"),
        bold: find("bold"),
        italic: find("italic"),
        align: find("align"),
        vertical: find("vertical"),
        size: find("size"),
        letterColor: find("letterColor"),
      } as Letters,
      linked: of("link"),
      caption: of("icon", "image", "pdf") && {
        shown: pieces.some((x) => isPicture(x) && !!x.text && !x.bare),
        value: { ribbon: find("ribbon"), above: find("above") } as Caption,
      },
      themed: of("ui"),
      dark: !!find("dark"),
      boxes: pieces.filter((x) => x.type !== "link").length,
      color: (find("tile") ?? find("color")) as string | undefined,
      fill: find("fill") as string | undefined,
      stroke: find("stroke") as number | undefined,
      dash: find("dash"),
      route: find("route"),
      heads: (find("heads") ?? [false, false]) as [boolean, boolean],
      correctable: correctable.length > 0,
      figure: shown.size === 1 ? figureOf([...shown][0]) : undefined,
      inked: correctable.some((x) => x.ink),
      asDrawn: correctable.every((x) => x.type === "shape" && !x.figure),
      loose: correctable.filter((x) => x.type === "shape" && !x.figure).length,
      toolbar: !!box && !busy && !editor.writing && this.place(box),
      field: this.writingField(scene.get(editor.writing)),
      one: single ? one : undefined,
    };
  }
  /** Above the selection, or below it when there is no room. */
  private place(box: { x: number; y: number; width: number; height: number }) {
    const { width, height } = this.editor.view;
    if (this.editor.tool !== "select" || width < 700) return { docked: true };
    // Above a topic it would hide those beside it.
    if (this.editor.mind.within)
      return { x: (width + this.editor.view.covered) / 2, y: 14 };
    const half = this.wide() / 2 + 8;
    // Beside the tools, and beside a panel that stays open.
    const free = this.library() && this.panel() ? 342 : 70;
    const x = Math.min(
      Math.max(box.x + box.width / 2, free + half),
      Math.max(width - half, width / 2),
    );
    const above = box.y - 74;
    const below = box.y + box.height + 40;
    const y = above > 8 ? above : below < height - 70 ? below : 12;
    return { docked: false, x, y };
  }
  private writingField(piece?: Piece) {
    if (!piece) return;
    if (piece.type === "mind" || piece.type === "table")
      return this.innerField();
    const { view, scene } = this.editor;
    const geometry = scene.geometry(piece.id);
    const size = geometry.size;
    const lines = Math.max(1, geometry.text.length);
    const high = lines * size * lineHeight;
    const text = piece.text ?? "";
    let [x, y, width, wrap, angle, color] = [0, 0, 0, true, 0, "#17302a"];
    let align: Align = "center";
    if (piece.type === "link") {
      const wide = geometry.text.map((line) => textWidth(line, size));
      width = Math.max(60, ...wide) + size * 2;
      x = geometry.middle!.x - width / 2;
      y = geometry.middle!.y - high / 2;
      wrap = false;
    } else if (piece.type === "ui") {
      // The lines have a field of their own below the component.
      const scale = 1;
      const at = view.toScreen({ x: piece.x, y: piece.y + piece.height });
      width = Math.max(260, piece.width * view.scale);
      const rows = Math.min(8, text.split("\n").length + 1);
      const face = "14px/20px system-ui, sans-serif";
      const place = { x: at.x, y: at.y + 8, width, high: rows * 20 + 20 };
      const part = "";
      const look = { align: "left", angle: 0, color, wrap: true, face, scale };
      return {
        id: piece.id,
        ...place,
        ...look,
        part,
        text,
        lines: true,
        paper: false,
        breaks: false,
        lined: null,
      };
    } else if (piece.type === "text" || piece.type === "frame") {
      align = (piece.type === "text" && piece.align) || "left";
      wrap = piece.type === "text" && !!piece.fixed;
      width = wrap ? piece.width : Math.max(piece.width, size * 3) + size;
      x = piece.x;
      y = piece.type === "frame" ? piece.y - 24 : piece.y;
      if (piece.type === "text") color = piece.color;
      angle = piece.type === "text" && wrap ? (piece.angle ?? 0) : 0;
    } else if (piece.type !== "card") {
      width = spaceOf(piece) + 2;
      const at = lettersAt(piece, geometry);
      const center = toWorld(piece, { x: piece.width / 2, y: at.middle });
      x = center.x - width / 2;
      y = center.y - high / 2;
      ({ align, color } = at);
      angle = piece.angle ?? 0;
    }
    const at = view.toScreen({ x, y });
    const letters = "font" in piece || "bold" in piece || "italic" in piece;
    const face = faceOf(letters ? (piece as Face) : {}, size * view.scale)
      // The line height belongs to the same rule.
      .replace("px ", `px/${lineHeight} `);
    return {
      id: piece.id,
      ...at,
      width,
      high,
      face,
      scale: view.scale,
      wrap,
      align,
      angle,
      color,
      text,
      part: "",
      paper: false,
      breaks: false,
      lined: null,
      lines: false,
    };
  }
  /** The field for a topic of a map or a cell of a table. */
  private innerField() {
    const { view, session } = this.editor;
    const field = session?.field();
    if (!field) return;
    const { text, align, color, size, face, paper, part } = field;
    const breaks = "breaks" in field && !!field.breaks;
    const { underline, strike } = face as Drawn;
    const lined = [underline && "underline", strike && "line-through"];
    return {
      id: session!.piece!.id,
      part,
      ...view.toScreen(field),
      // Room for the letter that is typed next. Cells keep their width.
      width: field.width + (session === this.editor.mind ? size : 1),
      high: field.height,
      face: fieldFace(face, size * view.scale),
      scale: view.scale,
      wrap: true,
      paper,
      breaks,
      lined: lined.filter(Boolean).join(" ") || null,
      ...{ text, align, color },
      angle: 0,
      lines: false,
    };
  }
  private chosen(pieces: Piece[]) {
    if (!pieces.length) return "";
    if (pieces.length > 1)
      return $localize`${pieces.length}:count: objects selected`;
    if (this.editor.table.within) return this.sayCells();
    const { topics, one, part, partData, joining } = this.editor.mind;
    if (joining)
      return $localize`Choose the topic to connect to, or press Escape.`;
    if (one) return this.sayTopic();
    if (topics.size) return $localize`${topics.size}:count: topics selected`;
    if (part)
      return (
        (part.type === "area" ? $localize`Group` : $localize`Connection`) +
        (partData?.text ? " “" + partData.text + "”" : "")
      );
    const all = this.editor.scene.all();
    return $localize`${this.nameOf(pieces[0])}:object: · ${all.indexOf(pieces[0]) + 1}:place: of ${all.length}:count:`;
  }
  /** Says where the chosen topic is, for people who do not see the map. */
  private sayTopic() {
    const { piece, one } = this.editor.mind;
    const { level } = layoutOf(piece!).nodes.get(one!.id)!;
    const below = piece!.topics.filter((x) => x.parent === one!.id).length;
    const name = one!.text.replace(/\s+/g, " ").slice(0, 60);
    return $localize`Topic “${name}:name:” · level ${level + 1}:level: · ${below}:count: below`;
  }
  /** Says what is chosen in a table, for people who do not see it. */
  private sayCells() {
    const { area, range, cell } = this.editor.table;
    const { top, bottom, left, right } = area!;
    const [row, column] = [top + 1, left + 1];
    const rows = bottom - top + 1;
    const columns = right - left + 1;
    if (range!.kind === "rows")
      return rows > 1
        ? $localize`Rows ${row}:first: to ${bottom + 1}:last:`
        : $localize`Row ${row}:row:`;
    if (range!.kind === "columns")
      return columns > 1
        ? $localize`Columns ${column}:first: to ${right + 1}:last:`
        : $localize`Column ${column}:column:`;
    // A merged one is one cell, and its words are more useful than its size.
    if (!this.editor.table.single)
      return $localize`${rows}:rows: × ${columns}:columns: cells`;
    const words = cell!.text.replace(/\s+/g, " ").slice(0, 60);
    return (
      $localize`Row ${row}:row:, column ${column}:column:` +
      (words ? ": " + words : "")
    );
  }
  nameOf(piece: Piece) {
    if (piece.type === "card") piece = this.live(piece);
    const text =
      piece.type === "mind"
        ? piece.topics[0].text
        : piece.type === "table"
          ? wordsOfTable(piece)[0]
          : piece.text;
    const words = text?.replace(/\s+/g, " ").slice(0, 40);
    if (piece.type === "text") return words || $localize`Text`;
    if (piece.type === "frame") return words || $localize`Frame`;
    if (piece.type === "image" || piece.type === "pdf") {
      const { asset } = piece;
      const item = this.store.items().find(({ id }) => id === asset);
      const plain =
        piece.type === "pdf" ? $localize`Document` : $localize`Image`;
      return words || item?.title || plain;
    }
    if (piece.type === "icon")
      return words || piece.icon.split(":")[1].replaceAll("-", " ");
    if (piece.type === "ui") {
      const { component } = piece;
      const [name] = isComponent(component) ? uiTexts[component] : [component];
      return words ? name + " “" + words + "”" : name;
    }
    const figure = piece.type === "shape" && figureOf(piece.figure);
    const card = piece.type === "card" && cardWords[piece.kind];
    const name = figure
      ? label(figure.name)
      : {
          shape: $localize`Free drawing`,
          note: $localize`Sticky note`,
          pad: $localize`Stack of sticky notes`,
          link: $localize`Connector`,
          card: card || "",
          mind: $localize`Mind map`,
          table: $localize`Table`,
        }[piece.type];
    return words ? name + " “" + words + "”" : name;
  }

  // Tools
  use(choice: Choice) {
    const shelf = isShelf(choice);
    const tool = shelf ? "select" : choice;
    const { library } = this;
    const same = shelf
      ? library() === choice
      : this.editor.tool === tool && !shelves.some((x) => x === library());
    this.panel.set(!same || !this.panel());
    const stays = shelf || choice === "icon";
    library.set(stays && this.panel() ? choice : null);
    this.menu.set(null);
    this.message.set("");
    this.editor.use(tool);
  }
  /** Keeps the keys working on the board after a click beside it. */
  back(event: MouseEvent) {
    const target = event.target as Element;
    if (this.presenter.steps()) {
      // The click that began it does not go on as well.
      if (!event.detail || target.closest("button, .board-context")) return;
      if (this.menu()) return this.menu.set(null);
      this.focus();
      return this.presenter.step(event.clientX < innerWidth / 3 ? -1 : 1);
    }
    const busy = this.menu() || this.editor.writing;
    if (event.detail && !busy && !target.closest("input, select, form"))
      this.focus();
  }
  private focus() {
    this.top().nativeElement.focus({ preventScroll: true });
  }
  /** Small screens need their room for drawing. */
  begin() {
    this.menu.set(null);
    this.message.set("");
    if (this.editor.view.width < 700) this.panel.set(false);
  }
  open(menu: Menu) {
    this.webProblem.set("");
    this.menu.set(this.menu() === menu ? null : menu);
  }
  /** The style of what comes next. */
  set(style: Partial<Editor["style"]>) {
    Object.assign(this.editor.style, style);
    this.editor.refresh();
  }
  pickShape(figure: Figure) {
    this.set({ figure: figure.id });
  }
  pickPart(part: Part) {
    this.set({ part });
    this.editor.use("icon");
  }
  insertPart(part: Part, point?: { x: number; y: number }) {
    this.set({ part });
    this.editor.insert("icon", point);
  }
  dragged(event: DragEvent) {
    const known = [partType, imageType, uiType, "Files", "text/uri-list"];
    if (!known.some((x) => event.dataTransfer?.types.includes(x))) return;
    event.preventDefault();
    event.dataTransfer!.dropEffect = "copy";
  }
  dropped(event: DragEvent) {
    const data = event.dataTransfer;
    if (!data) return;
    event.preventDefault();
    const { left, top } = this.stage().nativeElement.getBoundingClientRect();
    const at = { x: event.clientX - left, y: event.clientY - top };
    const point = this.editor.view.toWorld(at);
    const part = data.getData(partType);
    if (part) return this.insertPart(JSON.parse(part), point);
    const asset = data.getData(imageType);
    if (asset) return void this.addImages([asset], point);
    const component = data.getData(uiType);
    if (component) return this.addComponent(component, point);
    const files = [...data.files];
    const maps = files.filter(isMindFile);
    if (maps.length) void this.desk.open(maps, point);
    if (files.length > maps.length)
      return void this.addFiles(
        files.filter((x) => !isMindFile(x)),
        point,
      );
    if (maps.length) return;
    const [address] = data.getData("text/uri-list").split("\n");
    if (address) void this.addAddress(address.trim(), point);
  }

  /** Whether a button of the tools is pressed. */
  active(choice: Choice) {
    return (isShelf(choice) ? this.options() : this.ui().tool) === choice;
  }
  addComponent(id: string, point?: { x: number; y: number }) {
    if (!isComponent(id)) return;
    const { width, height } = components[id];
    const [, text] = uiTexts[id];
    this.editor.addComponent({ component: id, text, width, height }, point);
  }

  // Mind maps
  /** Opens the panel beside the tools with a part of what a map has. */
  openMind(tab: "topic" | "map" | "outline") {
    this.mindTab.set(tab);
    this.library.set("mind");
    this.panel.set(true);
  }
  mindTemplate(template: Template) {
    this.mindTab.set("topic");
    this.desk.add(mapOf(template));
  }
  /** Runs something on the map, and keeps the keys on the board. */
  onMind(run: (mind: Editor["mind"]) => void) {
    run(this.editor.mind);
    this.focus();
  }
  get mindSession() {
    return this.editor.mind;
  }

  // Presenting
  /** Opens only to present, and closes afterwards. */
  showing = input(false);
  presenter!: Presenter;
  presentMode = signal<Showing>("objects");
  /** What is in a frame appears one by one. */
  building = signal(false);
  private filled = false;
  openPresent() {
    const { one, count } = this.ui();
    const usual = usualOf(this.editor.scene.all());
    if (count > 1) this.presentMode.set("selection");
    else if (one?.type === "frame" || usual === "frames")
      this.presentMode.set("frames");
    else this.presentMode.set("objects");
    this.open("present");
  }
  slides = computed(() => {
    this.revision();
    return slidesOf(this.editor.scene.all()).map((x) => ({
      ...{ id: x.id, name: this.nameOf(x), skip: !!x.skip },
    }));
  });
  orderSlides(ids: number[]) {
    this.editor.orderSlides(ids);
  }
  skipSlide({ id, skip }: { id: number; skip: boolean }) {
    this.editor.skipSlide(id, skip);
  }
  present(mode: Showing = this.presentMode()) {
    const { scene, mind, pieces } = this.editor;
    const all = scene.all();
    const [one] = pieces;
    const frame = one?.type === "frame" ? one : undefined;
    const bounds = (x: Piece[]) => scene.whole(x);
    const map =
      mind.piece ??
      all.find((x): x is Of<"mind"> => mode === "map" && x.type === "mind");
    const from = pieces.length === 1 ? frame?.id : undefined;
    const steps = {
      frames: () => frameSteps(all, { build: this.building(), from }),
      objects: () => objectSteps(all, bounds),
      selection: () => objectSteps(all, bounds, pieces),
      frame: () =>
        frame ? objectSteps(all, bounds, [frame, ...inside(all, frame)]) : [],
      map: () => {
        if (!map) return [];
        const steps = mapSteps(map, new Set([map.id]));
        return [...steps, steps[0]];
      },
    }[mode]();
    const at = steps.findIndex((x) => mode === "frames" && x.about === from);
    this.menu.set(null);
    this.panel.set(false);
    this.message.set("");
    if (!this.presenter.start(steps, Math.max(0, at)))
      return this.message.set($localize`There is nothing to present yet.`);
    this.focus();
    // Without the right to do so, it fills the window.
    this.host.nativeElement.requestFullscreen?.().then(
      () => {
        this.filled = true;
        if (!this.presenter.steps()) this.shrink();
      },
      () => {},
    );
  }
  private shrink() {
    this.filled = false;
    if (document.fullscreenElement === this.host.nativeElement)
      void document.exitFullscreen();
  }
  /** Escape is taken by the browser while the screen is filled. */
  screenChanged() {
    if (this.filled && !document.fullscreenElement) this.presenter.finish();
  }
  private presented() {
    this.shrink();
    this.menu.set(null);
    if (this.showing()) return this.closed.emit();
    this.focus();
  }
  shownStep = computed(() => {
    const steps = this.presenter.steps();
    return steps?.all[steps.at];
  });
  stepName({ about, topic, count }: Step) {
    if (about === undefined) return $localize`Everything`;
    if (count) return $localize`${count}:count: objects`;
    const piece = this.editor.scene.get(about);
    if (!piece) return "";
    const found =
      piece.type === "mind" && piece.topics.find((x) => x.id === topic);
    return found
      ? found.text.replace(/\s+/g, " ").slice(0, 60)
      : this.nameOf(piece);
  }

  // Cards and links
  /** The card whose fields are open. */
  card = signal<number | null>(null);
  openCard = computed(() => {
    const piece = this.editor.scene.get(this.card());
    return piece?.type === "card" ? this.live(piece) : undefined;
  });
  private lives = new WeakMap<object, WeakMap<Card, Card>>();
  private recordOf({ record }: { record?: string }) {
    return record
      ? this.store.items().find(({ id }) => id === record)
      : undefined;
  }
  /** A connected card says what its ticket or feature says now. */
  private live = (card: Card): Card => {
    if (!card.record) return card;
    const item = this.recordOf(card);
    // Without its record it stands for nothing, and shows no chain.
    const from = item ?? card;
    let known = this.lives.get(from);
    if (!known) this.lives.set(from, (known = new WeakMap()));
    let live = known.get(card);
    if (!live) {
      const values = item ? cardOf(item) : { record: undefined };
      live = only({ ...card, ...values }) as Card;
      known.set(card, live);
    }
    return live;
  };
  private shown = new Map<number, Card>();
  /** Repaints connected cards, which grow when their records say more. */
  private async followRecords() {
    const { scene } = this.editor;
    for (const piece of scene.all()) {
      if (piece.type !== "card" || !piece.record) continue;
      const live = this.live(piece);
      const before = this.shown.get(piece.id);
      this.shown.set(piece.id, live);
      if (before && JSON.stringify(before) === JSON.stringify(live)) continue;
      scene.repaint(piece.id);
      const height = await heightOf(cardUi(live), this.stage().nativeElement);
      const now = scene.get(piece.id);
      if (now?.type === "card" && now.record && now.height < height)
        scene.adjust({ ...now, height });
    }
  }
  /** Makes a card independent. It keeps what it says. */
  detach() {
    const { one } = this.ui();
    if (one?.type !== "card") return;
    this.editor.update(one.id, { ...this.live(one), record: undefined });
    this.message.set(
      $localize`Detached. The card no longer follows its ticket or feature.`,
    );
  }
  /** The page of the ticket or feature that a card stands for. */
  private pageOf(card: { record?: string }) {
    const item = this.recordOf(card);
    return item?.parent
      ? toPath({
          page: item.kind === "Ticket" ? 3 : 2,
          project: item.parent,
          record: item.id,
        })
      : undefined;
  }
  pickCard(kind: CardKind) {
    this.set({ card: { ...this.editor.style.card, kind } });
    this.editor.use("card");
  }
  async bringRecord(item: Item) {
    const { kind } = this.editor.style.card;
    const id = this.editor.addCard({
      kind:
        item.kind === "Feature" ? "feature" : kind === "story" ? kind : "task",
      record: item.id,
      ...only(cardOf(item)),
    });
    await this.fitCard(id);
  }
  async saveCard(values: Partial<Card>) {
    const id = this.card();
    this.card.set(null);
    this.focus();
    if (id) await this.fitCard(id, values);
  }
  /** Gives a card new values and the height that they need. */
  private async fitCard(id: number, values: Partial<Card> = {}) {
    const { scene } = this.editor;
    const piece = scene.get(id);
    if (piece?.type !== "card") return;
    const next = only({ ...piece, ...values }) as Card;
    const height = await heightOf(
      cardUi(this.live(next)),
      this.stage().nativeElement,
    );
    this.editor.update(id, { ...values, height: Math.max(60, height) });
  }
  webProblem = signal("");
  /** Takes what was typed as the link of the selected object. */
  setWeb(event: Event, text: string) {
    event.preventDefault();
    const { one } = this.ui();
    const href = addressOf(text);
    if (text.trim() && !href)
      return this.webProblem.set(
        $localize`Enter a web address such as https://example.com.`,
      );
    this.webProblem.set("");
    if (one) this.editor.update(one.id, { href });
    this.menu.set(null);
    this.focus();
  }
  /** Any change of a border makes one that can be seen. */
  border(look: Pick<Look, "color" | "stroke" | "dash">) {
    const { stroke = 1.5, color = "#17302a" } = this.ui();
    this.restyle({ color, stroke, ...look });
  }

  // Images
  bringing = signal(false);
  imageProblems = signal<string[]>([]);
  images = computed(() =>
    this.store
      .items()
      .filter(
        ({ id, kind, parent, file }) =>
          kind === "Asset" &&
          parent === this.project().id &&
          id !== this.asset()?.id &&
          /^image\/|\/pdf$/.test(file?.type ?? ""),
      )
      .reverse(),
  );
  /** Pictures that came inside the file, in case their asset is gone. */
  private brought: ReturnType<typeof imagesIn> = new Map();
  private pictureOf = (asset: string) => {
    const item = this.store.items().find(({ id }) => id === asset);
    return item?.file
      ? { address: fileAddress(item), type: item.file.type as string }
      : this.brought.get(asset);
  };
  /** Where the PDF of an asset is. */
  private fileOf = (asset: string) => {
    const item = this.store.items().find(({ id }) => id === asset);
    return item?.file?.type === "application/pdf"
      ? fileAddress(item)
      : undefined;
  };
  private async documentOf(asset: string): Promise<never[] | Paper> {
    const { papers } = this.editor.renderer;
    try {
      const { numPages: pages } = await papers.open(asset);
      const [{ width, height }] = await papers.sizesOf(asset, [1]);
      return { asset, width, height, pages };
    } catch {
      const open = papers.sealed.has(asset) && (await this.unlock(asset));
      return open ? this.documentOf(asset) : [];
    }
  }
  async addImages(assets: string[], point?: { x: number; y: number }) {
    const found = await Promise.all(
      assets.map(async (asset) => {
        if (this.fileOf(asset)) return this.documentOf(asset);
        const { address = "" } = this.pictureOf(asset) ?? {};
        const image = await loadImage(address).catch(() => undefined);
        return image ? { asset, ...sizeOf(image) } : [];
      }),
    );
    const images = found.flat();
    if (images.length < assets.length)
      this.imageProblems.update((all) => [
        ...all,
        assets.some((x) => this.fileOf(x))
          ? assets.some((x) => this.papers.sealed.has(x))
            ? $localize`A locked PDF was not added, because its password is missing.`
            : $localize`A document could not be shown.`
          : $localize`A picture could not be shown.`,
      ]);
    this.editor.addImages(images, point);
  }
  async addFiles(files: File[], point?: { x: number; y: number }) {
    await this.bring(
      async (staging) =>
        staging.add(
          await Promise.all(files.map((file) => shrunk(file, maxAssetSize))),
        ),
      point,
    );
  }
  async addAddress(address: string, point?: { x: number; y: number }) {
    await this.bring((staging) => staging.fetch(address), point);
  }
  /** Keeps new pictures as assets and places them. */
  private async bring(
    run: (staging: Staging) => Promise<unknown>,
    point?: { x: number; y: number },
  ) {
    if (this.bringing()) return;
    this.bringing.set(true);
    this.message.set($localize`Adding pictures…`);
    const staging = new Staging(this.store);
    await run(staging);
    const problems = [...staging.problems()];
    for (const { key, name, type } of staging.files())
      if (!/^image\/|\/pdf$/.test(type)) {
        staging.drop(key);
        problems.push(name + " · " + $localize`This is not a picture.`);
      }
    const saved = await staging.save(this.project().id, {});
    for (const { name, problem } of staging.files())
      problems.push(name + " · " + problem);
    this.imageProblems.set(problems);
    this.bringing.set(false);
    // Dropping and pasting work without the panel, so this tells it as well.
    this.message.set(problems[0] ?? "");
    await this.addImages(saved, point);
  }

  // Documents
  /** What the toolbar says about a document on the board. */
  paperOf(piece: Of<"pdf">) {
    const item = this.store.items().find(({ id }) => id === piece.asset);
    return {
      name: item?.title ?? $localize`Document`,
      address: this.fileOf(piece.asset),
      file: item?.file?.name,
    };
  }
  get papers() {
    return this.editor.renderer.papers;
  }
  /** Documents that need a password first. */
  sealed = signal<ReadonlySet<string>>(new Set());
  /** The document whose password is asked for. */
  asking = signal<
    { asset: string; name: string; done: (open: boolean) => void } | undefined
  >(undefined);
  wrong = signal(false);
  unlocking = signal(false);
  private asked: Promise<unknown> = Promise.resolve();
  /** Asks for one password after another. Tells whether the file is open. */
  unlock(asset: string) {
    const next = this.asked.then(() => {
      if (!this.papers.sealed.has(asset)) return true;
      const item = this.store.items().find(({ id }) => id === asset);
      const name = item?.title ?? $localize`Document`;
      this.wrong.set(false);
      return new Promise<boolean>((done) =>
        this.asking.set({ asset, name, done }),
      );
    });
    this.asked = next;
    return next;
  }
  async tryPassword(password: string) {
    const asking = this.asking();
    if (!asking || this.unlocking()) return;
    this.unlocking.set(true);
    this.wrong.set(false);
    try {
      const open = await this.papers.unlock(asking.asset, password);
      if (open) this.answer(true);
      else this.wrong.set(true);
    } catch {
      this.answer(false);
      this.message.set($localize`This page could not be shown.`);
    } finally {
      this.unlocking.set(false);
    }
  }
  /** Closes the dialog. */
  answer(open: boolean) {
    const asking = this.asking();
    this.asking.set(undefined);
    this.focus();
    asking?.done(open);
  }
  private turns = 0;
  async turnPage(id: number, page: number) {
    const turn = ++this.turns;
    const piece = this.editor.scene.get(id);
    if (piece?.type !== "pdf") return;
    try {
      const [size] = await this.papers.sizesOf(piece.asset, [page]);
      if (turn !== this.turns) return;
      this.editor.turnPage(id, size);
      this.message.set($localize`Page ${page}:page: of ${piece.pages}:count:`);
    } catch {
      this.message.set($localize`This page could not be shown.`);
    }
  }
  async layPages(piece: Of<"pdf">, pages: number[]) {
    this.menu.set(null);
    try {
      const sizes = await this.papers.sizesOf(piece.asset, pages);
      this.editor.layPages(piece.id, sizes);
      this.message.set($localize`Pages on the board: ${pages.length}:count:`);
    } catch {
      this.message.set($localize`This page could not be shown.`);
    }
    this.focus();
  }
  /** The document that is open over the board. */
  reading = signal<Of<"pdf"> | undefined>(undefined);
  read(piece: Of<"pdf">) {
    this.menu.set(null);
    if (this.sealed().has(piece.asset)) void this.unlock(piece.asset);
    else if (this.fileOf(piece.asset)) this.reading.set(piece);
  }
  /** The document that fills the screen. */
  playing = signal<{ pdf: PDFDocumentProxy } | undefined>(undefined);
  shownPage = signal(1);
  async showPaper({ asset, page }: Of<"pdf">) {
    this.menu.set(null);
    this.papers.held = asset;
    try {
      const pdf = await this.papers.open(asset);
      this.shownPage.set(page);
      this.playing.set({ pdf });
    } catch {
      this.message.set($localize`This page could not be shown.`);
    }
  }
  closePaper() {
    this.reading.set(undefined);
    this.playing.set(undefined);
    this.papers.held = undefined;
    this.focus();
  }

  isShape = computed(() => {
    const { figure } = this.ui().style;
    this.revision();
    return (x: Figure) => x.id === figure;
  });
  drawable = [...figures.filter((x) => x.group === "Shapes"), ...more].filter(
    ({ turns, id }) => !turns && id !== "Shapes/Line",
  );
  /** How the text of the next notes is set. */
  setLetters(letters: Letters) {
    Object.assign(this.editor.style.letters.note, letters);
    this.editor.refresh();
  }
  takeNext() {
    this.editor.takeNext();
  }
  endless(on: boolean) {
    this.editor.endless(on);
  }

  // Tables
  addTable(table: NewTable, point?: { x: number; y: number }) {
    const { view } = this.editor;
    if (view.scale < 0.4) view.zoom(1);
    this.editor.addTable(table, point);
    if (view.width < 700) this.panel.set(false);
    this.focus();
  }
  styleTable() {
    this.library.set("table");
    this.panel.set(true);
    this.menu.set(null);
  }
  /** The cells that could not be merged, while the message tells why. */
  private refusal?: TableSession["range"];
  private whyNotMerged(problem: MergeProblem) {
    if (problem.type === "rows")
      return $localize`The header, subheaders and the total are only merged within their own row.`;
    const sizes = problem.sizes.join(", ");
    return sizes
      ? $localize`A subheader is merged in even groups. Choose the whole row or groups of this size: ${sizes}:sizes:`
      : $localize`This subheader can only be merged as a whole row.`;
  }
  onTable(run: (session: TableSession) => void) {
    run(this.editor.table);
  }
  tableText = tableText;
  get tableSession() {
    return this.editor.table;
  }
  async copyMarkdown() {
    const { piece } = this.editor.table;
    if (!piece) return;
    const copied = await navigator.clipboard
      .writeText(toMarkdown(piece))
      .then(() => true)
      .catch(() => false);
    this.message.set(
      copied
        ? $localize`Copied as Markdown.`
        : $localize`The browser did not allow copying.`,
    );
  }
  /** The text that many notes are made of, while that is asked. */
  bulk = signal<string | null>(null);
  addNotes({ texts, ...rest }: Bulk) {
    this.bulk.set(null);
    this.editor.addNotes(texts, rest);
    this.message.set($localize`Notes added: ${texts.length}:count:`);
    this.focus();
  }
  insert(tool: "shape" | "note" | "text" | "frame" | "icon" | "card") {
    this.editor.insert(tool);
    if (tool === "shape" || tool === "frame") this.focus();
  }
  frame(width: number, height: number) {
    this.editor.frameSize = { width, height };
    this.insert("frame");
  }
  jump(id: number) {
    this.editor.use("select");
    this.editor.select([id]);
    this.editor.fit(true);
  }

  // Correction
  similar = computed<Found[]>(() =>
    this.menu() === "figure" && this.ui().ids ? this.editor.similar() : [],
  );
  similarFigures = computed(() => this.similar().map(({ figure }) => figure));
  isChosen = computed(() => {
    const { figure } = this.ui();
    return (x: Figure) => x === figure;
  });
  offered = computed(() => {
    this.ui();
    return [
      ...groups.map((group) => ({ group, list: this.of(group) })),
      { group: "More shapes", list: more },
    ].map(({ group, list }) => ({
      group,
      list: list.filter(this.editor.offers),
    }));
  });
  show(figure: Figure | null) {
    const found = this.similar().find((x) => x.figure === figure);
    this.editor.show(figure, found);
    this.message.set(
      figure
        ? $localize`Changed to ${label(figure.name)}:figure:`
        : $localize`This is your drawing again.`,
    );
    this.menu.set(null);
    this.focus();
  }
  correctEach() {
    this.editor.correctEach();
  }
  of(group: Group) {
    return figures.filter((figure) => figure.group === group);
  }
  isEnabled = computed(() => {
    const enabled = this.enabled();
    return ({ id }: Figure) => enabled.has(id);
  });
  count(group: Group) {
    return this.of(group).filter(this.isEnabled()).length;
  }
  enable(figures: Figure[], on: boolean) {
    this.enabled.update((all) => {
      const next = new Set(all);
      for (const { id } of figures) on ? next.add(id) : next.delete(id);
      return next;
    });
  }

  // Selection
  restyle(look: Look) {
    this.editor.restyle(look);
  }
  head(at: 0 | 1) {
    const heads = [...this.ui().heads] as [boolean, boolean];
    heads[at] = !heads[at];
    this.restyle({ heads });
  }
  align(edge: Edge) {
    this.editor.align(edge);
  }
  distribute(across: boolean) {
    this.editor.distribute(across);
  }
  react(emoji: string) {
    const ids = this.editor.pieces.filter((x) => x.type !== "link");
    this.reactions.toggle(
      ids.map(({ id }) => id),
      emoji,
    );
  }
  /** Reactions to all chosen objects, each person once. */
  private reactionsOf(pieces: Piece[]) {
    const found = new Map<string, Chosen>();
    const boxed = pieces.filter((x) => x.type !== "link");
    for (const { id } of boxed)
      for (const { emoji, names, mine } of this.editor.scene.reactionsOf(id)) {
        const known = found.get(emoji);
        if (!known) found.set(emoji, { emoji, names, mine });
        else {
          known.names = [...new Set([...known.names, ...names])];
          known.mine &&= mine;
        }
      }
    // Only what all objects have is taken back by the next click.
    for (const entry of found.values())
      entry.mine &&= boxed.every(({ id }) =>
        this.editor.scene
          .reactionsOf(id)
          .some((x) => x.emoji === entry.emoji && x.mine),
      );
    return [...found.values()];
  }
  shared = () => sharedWords(this.current());
  /** The selection with what connected cards say now. */
  private current = () =>
    this.editor.pieces.map((x) => (x.type === "card" ? this.live(x) : x));
  cluster({ by, fragments, framed }: Clustering) {
    this.menu.set(null);
    const nameOf = (key: string) => this.clusterName(by, key);
    const found = this.editor.cluster(
      by,
      fragments,
      framed ? nameOf : undefined,
    );
    const list = new Intl.ListFormat(this.locale).format(
      found.map(({ key, count }) => `${nameOf(key)} (${count})`),
    );
    this.message.set(
      $localize`${found.length}:count: clusters: ${list}:list:`.slice(0, 300),
    );
    this.focus();
  }
  private clusterName(by: By, key: string) {
    if (by === "color" && key)
      return (
        [...this.notes, ...this.colors()].find((x) => x.value === key)?.name ??
        key
      );
    return (
      key ||
      {
        color: $localize`No color`,
        font: $localize`Usual font`,
        author: $localize`No author`,
        label: $localize`No label`,
        words: $localize`Everything else`,
      }[by]
    );
  }
  /** How the caption of the next component looks. */
  setCaption(look: Caption) {
    this.set({ caption: only({ ...this.editor.style.caption, ...look }) });
  }
  showCaption(on: boolean) {
    this.editor.caption(on, (piece) => this.nameOf(piece));
  }
  mark(label: Label, on: boolean) {
    this.editor.mark(label, on);
  }
  /** Labels of the whole board, to use them again. */
  offeredLabels = () => labelsOf(this.editor.scene.all());
  sign(on: boolean) {
    this.editor.sign(on);
  }
  authorTitle = (names: string[]) =>
    $localize`Show the author: ${names.slice(0, 5).join(", ")}:names:`;
  run(
    what:
      | "duplicate"
      | "remove"
      | "connect"
      | "tidy"
      | "group"
      | "ungroup"
      | "lock"
      | "unlock"
      | "front"
      | "back"
      | "undo"
      | "redo",
  ) {
    const { editor } = this;
    const inner = editor.session?.within ? editor.session : undefined;
    ({
      duplicate: () => (inner ?? editor).duplicate(),
      remove: () => (inner ? inner.remove() : editor.remove()),
      connect: () => editor.connect(),
      tidy: () => editor.tidy(),
      group: () => editor.group(true),
      ungroup: () => editor.group(false),
      lock: () => editor.lock(true),
      unlock: () => editor.lock(false),
      front: () => editor.order(true),
      back: () => editor.order(false),
      undo: () => editor.go(true),
      redo: () => editor.go(false),
    })[what]();
    if (what === "undo" || what === "redo") this.message.set("");
  }
  write() {
    const [piece] = this.editor.pieces;
    const { session } = this.editor;
    if (session?.within) session.write();
    else if (piece) this.editor.write(piece.id);
  }
  type(text: string) {
    this.editor.type(text);
  }
  /** A field that is left late must not end the writing in the next object. */
  wrote(id: number) {
    if (this.editor.writing === id) this.editor.wrote();
  }
  typed(event: KeyboardEvent, id: number) {
    event.stopPropagation();
    if (event.isComposing) return;
    const enter = event.key === "Enter";
    const { mind, table, writing } = this.editor;
    if (writing && table.writing) {
      const { shiftKey } = event;
      const tab = event.key === "Tab";
      if (!tab && event.key !== "Escape" && !(enter && !shiftKey)) return;
      event.preventDefault();
      this.wrote(id);
      this.focus();
      if (tab) table.tab(shiftKey);
      else if (enter) table.go(1, 0);
      return;
    }
    if (writing && mind.writing) {
      // Tab goes on with the next topic, Shift and Enter begin a new line.
      const next = event.key === "Tab" && !event.shiftKey;
      const last = event.key === "Escape" || (enter && !event.shiftKey);
      if (!next && !last) return;
      event.preventDefault();
      this.wrote(id);
      this.focus();
      if (next) mind.child();
      return;
    }
    const done =
      event.key === "Escape" || (enter && (event.metaKey || event.ctrlKey));
    if (!done && !(enter && this.ui().one?.type === "frame")) return;
    event.preventDefault();
    this.wrote(id);
    this.focus();
  }

  // View
  zoom(by: number) {
    this.editor.view.zoom(this.editor.view.scale * by);
  }
  whole() {
    this.editor.view.zoom(1);
  }
  fitAll(selection = false) {
    this.editor.fit(selection);
  }
  setFormat(id: string) {
    this.editor.setFormat(formatOf(id));
    this.keepSoon();
  }
  mapped(event: PointerEvent, down = false) {
    if (down) (event.target as Element).setPointerCapture(event.pointerId);
    if (event.buttons) this.minimap.go({ x: event.clientX, y: event.clientY });
  }

  // Keyboard and clipboard
  private typing(target: EventTarget | null) {
    return (
      target instanceof Element &&
      target.matches("input, select, option, textarea")
    );
  }
  released(event: KeyboardEvent) {
    if (event.key === " ") this.input.space(false);
  }
  key(event: KeyboardEvent) {
    const { editor } = this;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (this.presenter.steps()) return this.presentKey(event, key);
    const board = event.target === this.top().nativeElement;
    // Letters that come before the field is there belong to it as well.
    const { session } = editor;
    if (session?.writing && board) {
      if (event.key.length !== 1 || mod)
        return this.typed(event, session.piece!.id);
      event.preventDefault();
      return session.type((session.field()?.text ?? "") + event.key);
    }
    if (key === "escape") {
      if (this.menu()) this.menu.set(null);
      else if (editor.mind.joining) editor.mind.relate();
      else if (editor.mind.within && !editor.cancel()) editor.mind.pick([]);
      else if (editor.table.within && !editor.cancel()) editor.table.pick();
      else if (!editor.cancel()) {
        if (editor.selection.size) editor.select([]);
        else {
          editor.use("select");
          this.library.set(null);
        }
      }
      this.message.set("");
      return this.focus();
    }
    if (mod && key === "s") {
      event.preventDefault();
      return void this.save();
    }
    if (this.typing(event.target)) return;
    const own = board && session?.key(event);
    if (own) {
      event.preventDefault();
      return own();
    }
    const run = mod ? this.withMod(event, key) : this.plain(event, key, board);
    if (!run) return;
    event.preventDefault();
    run();
  }
  private presentKey(event: KeyboardEvent, key: string) {
    const by = {
      arrowright: 1,
      arrowdown: 1,
      pagedown: 1,
      " ": 1,
      enter: 1,
      arrowleft: -1,
      arrowup: -1,
      pageup: -1,
    }[key];
    // Buttons answer these keys by themselves.
    const button = (event.target as Element).matches("button");
    const { presenter } = this;
    if (key === "escape" && this.menu()) this.menu.set(null);
    else if (key === "escape") presenter.finish();
    else if (key === "home") presenter.go(0);
    else if (key === "end") presenter.go(presenter.steps()!.all.length - 1);
    else if (by && !(button && (key === " " || key === "enter")))
      presenter.step(by);
    else return;
    event.preventDefault();
  }
  private withMod({ shiftKey }: KeyboardEvent, key: string) {
    const { editor } = this;
    return {
      z: () => this.run(shiftKey ? "redo" : "undo"),
      y: () => this.run("redo"),
      a: () => editor.selectAll(),
      d: () => editor.duplicate(),
      g: () => editor.group(!shiftKey),
      "+": () => this.zoom(1.25),
      "=": () => this.zoom(1.25),
      "-": () => this.zoom(0.8),
      "0": () => this.whole(),
    }[key];
  }
  private plain(event: KeyboardEvent, key: string, board: boolean) {
    const { editor } = this;
    const { shiftKey } = event;
    if (editor.selection.size) {
      const step = shiftKey ? 1 : 10;
      const run = {
        delete: () => editor.remove(),
        backspace: () => editor.remove(),
        arrowleft: () => editor.nudge(-step, 0),
        arrowright: () => editor.nudge(step, 0),
        arrowup: () => editor.nudge(0, -step),
        arrowdown: () => editor.nudge(0, step),
        "[": () => editor.order(false),
        "]": () => editor.order(true),
        "+": () => editor.grow(1.1),
        "=": () => editor.grow(1.1),
        "-": () => editor.grow(1 / 1.1),
        ",": () => editor.turn(-15),
        ".": () => editor.turn(15),
      }[key];
      if (run) return run;
    }
    // Single letters work only on the board, so they surprise nobody.
    if (!board) return;
    if (event.code === "Digit1" && shiftKey) return () => this.fitAll();
    if (event.code === "Digit2" && shiftKey) return () => this.fitAll(true);
    const tool = this.tools.find((x) => x.key.toLowerCase() === key);
    if (tool && !shiftKey) return () => this.use(tool.id);
    const { view } = editor;
    return {
      arrowleft: () => view.pan(-80, 0),
      arrowright: () => view.pan(80, 0),
      arrowup: () => view.pan(0, -80),
      arrowdown: () => view.pan(0, 80),
      " ": () => this.input.space(true),
      enter: () =>
        shiftKey
          ? this.takeNext()
          : editor.selection.size
            ? this.write()
            : this.enter(),
      pagedown: () => this.step(1, shiftKey),
      pageup: () => this.step(-1, shiftKey),
      "?": () => this.open("help"),
    }[key];
  }
  /** Places what the tool makes, without a pointer. */
  private enter() {
    const { tool } = this.editor;
    if (tool === "shape" || tool === "note" || tool === "text")
      this.insert(tool);
    if (tool === "frame" || tool === "icon" || tool === "card")
      this.insert(tool);
  }
  private step(way: 1 | -1, add: boolean) {
    if (this.editor.tool !== "select") this.editor.use("select");
    this.editor.next(way, add);
  }
  private outside(event: ClipboardEvent) {
    const active = document.activeElement;
    return (
      !!this.reading() ||
      !!this.playing() ||
      !!this.presenter.steps() ||
      !event.clipboardData ||
      this.typing(active) ||
      !this.host.nativeElement.contains(active)
    );
  }
  copy(event: ClipboardEvent, cut = false) {
    const { editor } = this;
    if (this.outside(event) || !editor.selection.size) return;
    event.preventDefault();
    const topics = editor.mind.copy();
    if (topics) {
      event.clipboardData!.setData(topicClip, JSON.stringify(topics.topics));
      event.clipboardData!.setData("text/plain", topics.text);
      if (cut) editor.mind.remove();
      return;
    }
    const cells = editor.table.copy();
    if (cells !== undefined) {
      event.clipboardData!.setData("text/plain", cells);
      if (cut) editor.table.remove();
      return;
    }
    const pieces = editor.copied();
    const texts = pieces.flatMap((x) =>
      x.type === "table"
        ? toTabs(x.rows.map((row) => textsOf(row, x.columns.length)))
        : x.text || [],
    );
    event.clipboardData!.setData(clip, JSON.stringify(pieces));
    event.clipboardData!.setData("text/plain", texts.join("\n"));
    editor.pastes = cut ? -1 : 0;
    if (cut) editor.remove();
  }
  paste(event: ClipboardEvent) {
    if (this.outside(event)) return;
    const { editor } = this;
    const own = event.clipboardData!.getData(clip);
    const text = event.clipboardData!.getData("text/plain").trim();
    const files = [...event.clipboardData!.files];
    if (!own && !text && !files.length) return;
    event.preventDefault();
    if (editor.mind.one && !own && text) {
      let topics: unknown;
      try {
        topics = JSON.parse(event.clipboardData!.getData(topicClip) || "0");
      } catch {}
      if (editor.mind.paste(topics, text)) return;
    }
    const raw = event.clipboardData!.getData("text/plain");
    if (editor.table.within && !own && raw) return void editor.table.paste(raw);
    if (!own && !text) return void this.addFiles(files);
    try {
      if (own && editor.paste(JSON.parse(own))) return;
    } catch {}
    if (!text) return;
    // Several lines are most likely meant for several notes.
    if (editor.tool === "note" && text.includes("\n"))
      return this.bulk.set(text);
    const table = isTable(raw) && readTable(raw);
    if (table) return this.addTable(tableFrom(table));
    editor.insert("text");
    editor.type(text);
    editor.wrote();
  }

  // Saving
  /** Whether a draft was brought back, which also counts as a change. */
  private unsaved = false;
  /** Writing the whole board is slow, so it waits for a pause. */
  private keepSoon() {
    if (this.ready) this.keeping ??= setTimeout(() => this.keep(true), 600);
  }
  keep(wait = false) {
    if (!this.keeping) return;
    clearTimeout(this.keeping);
    this.keeping = undefined;
    if (wait && this.editor.busy) return this.keepSoon();
    try {
      const { scene, format, region } = this.editor;
      const pieces = scene.all();
      const board = { version: 2, format: format?.id, region, pieces };
      sessionStorage.setItem(this.draft, JSON.stringify(board));
      const { waiting } = this.reactions;
      sessionStorage.setItem(this.waiting, JSON.stringify(waiting));
    } catch {}
  }
  /** Asks first when something would be lost. */
  leaving = signal(false);
  close() {
    const changed =
      this.unsaved ||
      this.editor.scene.canUndo ||
      this.reactions.waiting.length > 0;
    if (changed && !this.leaving()) return this.leaving.set(true);
    this.forget();
    this.closed.emit();
  }
  private forget() {
    this.ready = false;
    clearTimeout(this.keeping);
    this.keeping = undefined;
    try {
      sessionStorage.removeItem(this.draft);
      sessionStorage.removeItem(this.waiting);
    } catch {}
  }
  async save(event?: Event) {
    event?.preventDefault();
    if (this.busy()) return;
    const { editor } = this;
    editor.wrote();
    editor.correct();
    const title = this.title().trim();
    const { scene, format, region } = editor;
    if (!scene.size || !title) {
      this.problem.set(
        title
          ? $localize`Draw something first.`
          : $localize`Enter a name to save the illustration.`,
      );
      return;
    }
    this.busy.set(true);
    // The picture shows cards as they are now.
    const pieces = scene
      .all()
      .map((x) =>
        x.type === "card" && x.record
          ? { ...this.live(x), record: x.record }
          : x,
      );
    try {
      await Promise.all(
        pieces.flatMap((x) =>
          x.type === "icon"
            ? loadIcon(x.icon)
            : x.type === "mind"
              ? x.topics.flatMap(({ icon }) => (icon ? loadIcon(icon) : []))
              : [],
        ),
      );
    } catch {
      this.busy.set(false);
      this.problem.set($localize`Some icons could not be loaded. Try again.`);
      return;
    }
    const sizes = new Map<string, { width: number; height: number }>();
    const shown = pieces.flatMap((x) => {
      if (x.type === "image" || x.type === "pdf")
        return { asset: keyOf(x), width: x.width, height: x.height };
      if (x.type !== "mind") return [];
      const { scale = 1 } = x;
      return x.topics.flatMap(({ image }) =>
        image
          ? {
              ...image,
              width: image.width * scale,
              height: image.height * scale,
            }
          : [],
      );
    });
    for (const { asset, width, height } of shown)
      if (width > (sizes.get(asset)?.width ?? 0))
        sizes.set(asset, { width, height });
    const pages = new Map(
      pieces.flatMap((x) => (x.type === "pdf" ? [[keyOf(x), x]] : [])),
    );
    // A document that is gone keeps the picture that it was saved with.
    const paint = async (key: string, most: number) => {
      const page = pages.get(key);
      if (!page || !this.fileOf(page.asset)) return undefined;
      // The file goes to people who do not know the password.
      if (await this.papers.isProtected(page.asset)) return lockedPage(page);
      return this.papers.paint(page.asset, page.page, most);
    };
    const finest = densityOf(sizes.values());
    const embed = await prepare(sizes, this.pictureOf, paint, finest).catch(
      () => undefined,
    );
    if (!embed) {
      this.busy.set(false);
      this.problem.set(
        $localize`Some pictures could not be loaded. Remove them or try again.`,
      );
      return;
    }
    const rules = await fontRules(
      pieces.flatMap((x): Used[] => {
        if (x.type === "mind") {
          const text = x.topics.map(({ text }) => text).join(" ");
          return [false, true].map((bold) => ({ font: x.font, bold, text }));
        }
        if (x.type === "table") {
          const text = wordsOfTable(x).join(" ");
          return fontsOf(x).flatMap((font) =>
            [false, true].map((bold) => ({ font, bold, text })),
          );
        }
        const { text } = scene.geometry(x.id);
        return "font" in x ? [{ ...x, text: text.join(" ") }] : [];
      }),
    );
    // The words of components come with their styles.
    const own = pieces.some((x) => x.type === "ui" || x.type === "card");
    const styles = own ? await uiStyles() : "";
    const write = async (density: number) => {
      const pictures = await embed(density);
      return new TextEncoder().encode(
        toSvg(
          { pieces, format, region },
          title,
          (id) => scene.geometry(id),
          rules + styles,
          pictures,
        ),
      );
    };
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = await write(finest);
      // Many pictures share the space by getting fewer pixels.
      for (const part of [0.6, 0.35, 0.2])
        if (sizes.size && bytes.length > maxAssetSize)
          bytes = await write(finest * part);
    } catch {
      this.problem.set(
        $localize`Some pictures could not be loaded. Remove them or try again.`,
      );
      return;
    } finally {
      this.busy.set(false);
    }
    if (bytes.length > maxAssetSize) {
      this.problem.set(
        $localize`This illustration is larger than 2 MiB. Remove some pictures or free drawings.`,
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
    if (!problem) {
      if (!asset) this.made.set(this.store.latest);
      this.reactions.saved = new Set(pieces.map(({ id }) => id));
      await this.reactions.send();
    }
    this.busy.set(false);
    this.problem.set(problem);
    if (problem) return;
    this.forget();
    this.saved.emit(title);
  }
}
