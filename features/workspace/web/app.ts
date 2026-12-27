import { MarkdownEditor } from "./markdown-editor";
import { Markdown } from "./markdown";
import { Comments } from "./comments";
import { Settings } from "./settings";
import { Accounts, AgentApproval, SelfRegistration } from "../../mcp/web";
import { Plugins, PluginSettings } from "../../plugins/web";
import { SpecSync } from "../../specs/web";
import { Workspace, client } from "./workspace";
import {
  Account,
  AccountPanel,
  AccountSync,
  EmailOutbox,
  EmailSettings,
} from "../../accounts/web";
import {
  display,
  editKind,
  emptyPages,
  fileStorage,
  label,
  nameHints,
  newKind,
  pages,
  spoken,
} from "./labels";
import { StyleGuideForm } from "./projects/style-guide";
import { StyleGuideFields } from "./projects/style-guide-fields";
import { OwnerPicker } from "./projects/owner";
import { Person } from "./person";
import { FeatureCard } from "./features/card";
import { FeaturePage } from "./features/feature";
import { Portfolio } from "./projects/portfolio";
import { Assets } from "./projects/assets";
import {
  assetKey,
  assetKeys,
  type Attachment,
  type AssetKey,
} from "../../../packages/shared";
import { AssetPage } from "./assets/asset";
import { Library } from "./assets/library";
import { Designer } from "./drawing/designer";
import { Breadcrumbs, type Crumb } from "./breadcrumbs";
import { fromPath, settingsPath, toPath } from "./route";
import { Copy } from "./copy";
import { SearchHighlight } from "./search-highlight";
import { defaultThread, ThreadType, threadType } from "./thread-type";
import { readAttachment } from "./read-file";
import { TicketPage } from "./tickets/ticket";
import { Tags, splitTags } from "./tags";
import { examples, optionIcon, topicHint } from "./editor";
import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  Component,
  effect,
  inject,
  Injector,
  signal,
  ElementRef,
  viewChild,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import {
  formats,
  fields,
  availability,
  choices,
  days,
  isDropped,
  people,
  statuses,
  threadTypes,
  type Item,
  type Kind,
} from "../../../packages/shared";

@Component({
  selector: "lit-app",
  imports: [
    Markdown,
    MarkdownEditor,
    Comments,
    Settings,
    EmailSettings,
    EmailOutbox,
    AccountSync,
    PluginSettings,
    SpecSync,
    Accounts,
    AgentApproval,
    SelfRegistration,
    AccountPanel,
    OwnerPicker,
    FeatureCard,
    FeaturePage,
    Person,
    Portfolio,
    StyleGuideFields,
    Assets,
    AssetPage,
    Designer,
    Library,
    Breadcrumbs,
    Copy,
    SearchHighlight,
    ThreadType,
    TicketPage,
    Tags,
    FormsModule,
    NgTemplateOutlet,
  ],
  templateUrl: "./app.html",
  host: { "(window:popstate)": "arrive()" },
})
export class App {
  store = inject(Workspace);
  pages = pages;
  /** Assets are a part of the portfolio, so the menu does not list them. */
  menu = pages.slice(0, 5);
  emptyPages = emptyPages;
  newKind = newKind;
  editKind = editKind;
  nameHints = nameHints;
  spoken = spoken;
  label = label;
  display = display;
  fileStorage = fileStorage;
  kinds: Kind[] = [
    "Project",
    "Project",
    "Feature",
    "Ticket",
    "Discussion",
    "Asset",
  ];
  page = 0;
  selected = "";
  ready = signal(false);
  dialog = viewChild.required<ElementRef<HTMLDialogElement>>("editor");
  draft!: Item;
  /** A closed editor renders nothing, so its labels stay unique. */
  editing = signal(false);
  guide = new StyleGuideForm();
  saveDraft() {
    if (this.draft.kind === "Project") {
      if (this.guide.fields().invalid()) return;
      this.draft.styleGuide = this.guide.value();
      if (this.draft.data["Style guide"] !== undefined) {
        this.draft.data["Style guide"] = this.guide.notes().value();
      }
    }
    return this.save(this.draft);
  }
  fields = fields;
  choices = choices;
  splitTags = splitTags;
  examples = examples;
  topicHint = topicHint;
  optionIcon = optionIcon;
  availability = availability;
  statuses = statuses;
  columns = statuses.filter((status) => !isDropped(status));
  /** How many of these tickets the board leaves out. */
  offBoard(items: Item[]) {
    return items.filter((x) => isDropped(x.data.Status)).length;
  }
  searches = [""];
  filter = "";
  board = true;
  saving = signal(false);
  problem = signal("");
  key = "";
  previous = "";
  account = inject(Account);
  plugins = inject(Plugins);
  settingsPath = settingsPath;
  private injector = inject(Injector);
  private element = inject<ElementRef<HTMLElement>>(ElementRef);
  constructor() {
    const { pathname } = location;
    // The way back from the own account leads to where it was opened.
    effect(() => {
      if (
        this.ready() &&
        this.account.screen() === "login" &&
        this.path === settingsPath
      )
        this.account.screen.set("preferences");
    });
    effect(() => {
      if (this.account.info()?.user?.admin) void this.plugins.load();
    });
    this.account
      .init()
      .then(async (user) => {
        if (!user) return;
        return this.store.open().then((id) => {
          this.ready.set(true);
          if (pathname !== "/") this.show(pathname);
          else if (id) this.show(toPath({ page: 1, project: id, record: "" }));
          else this.show("/projects");
          history.replaceState(null, "", this.path);
        });
      })
      .catch(() =>
        this.account.error.set(
          $localize`Could not load the workspace. Reload to reconnect.`,
        ),
      );
  }
  get project() {
    return this.store.items().find((x) => x.id === this.selected);
  }
  /** The feature or ticket whose page is open. */
  opened = "";
  get openRecord() {
    return this.records.find(({ id }) => id === this.opened);
  }
  get features() {
    return this.store
      .items()
      .filter((x) => x.kind === "Feature" && x.parent === this.draft.parent);
  }
  featureOf(ticket: Item) {
    const id = ticket.data.Feature;
    return id && this.store.items().find((x) => x.id === id);
  }
  openFeature(id: string) {
    this.go(2, id);
  }
  openTicket(id: string) {
    this.go(3, id);
  }
  openDiscussion(id: string) {
    this.go(4, id);
  }
  newTicket(feature: string) {
    this.edit(undefined, this.selected, undefined, "Ticket");
    this.draft.data.Feature = feature;
  }
  get kind() {
    return this.kinds[this.page];
  }
  get searchTerms() {
    return this.searches.map((query) => query.trim()).filter(Boolean);
  }
  addSearch() {
    if (this.searches.length < 5) this.searches.push("");
  }
  searchLabel(index: number) {
    return $localize`Search ${index + 1}:number:`;
  }

  removeSearchLabel(index: number) {
    return $localize`Remove search ${index + 1}:number:`;
  }

  removeSearch(index: number) {
    if (index > 0 && index < this.searches.length)
      this.searches.splice(index, 1);
  }
  assetKey = assetKey;
  assetKeys = assetKeys;
  setAssets(key: AssetKey, files: Attachment[]) {
    this.draft.assets ??= {};
    this.draft.assets[key] = files;
  }
  searchText(x: Item) {
    const text = this.filter
      ? x.data[this.filter] || ""
      : [x.title, x.id, ...Object.values(x.data)].join(" ");
    const names = assetKeys
      .filter((k) => !this.filter || k === this.filter)
      .flatMap((k) => x.assets?.[k]?.map((file) => file.name) ?? []);
    const styles =
      !this.filter || this.filter === "Style guide"
        ? x.styleGuide?.flatMap((row) => Object.values(row))
        : [];
    const feature = this.featureOf(x);
    return [
      text,
      ...names,
      ...(styles ?? []),
      feature ? feature.title : "",
    ].join(" ");
  }
  get records() {
    const terms = this.searchTerms.map((term) => term.toLowerCase());
    return this.store
      .items()
      .filter(
        (x) =>
          x.kind === this.kind &&
          (this.page === 0 || x.parent === (this.selected || null)) &&
          (!this.thread || threadType(x.data["Thread type"]) === this.thread) &&
          (!terms.length ||
            terms.some((term) =>
              this.searchText(x).toLowerCase().includes(term),
            )),
      );
  }
  /** The thread type the discussions are narrowed to. */
  thread = "";
  threadTypes = threadTypes;
  threadType = threadType;
  get threads() {
    const all = this.store
      .items()
      .filter((x) => x.kind === "Discussion" && x.parent === this.selected);
    const types = threadTypes
      .map((type) => ({
        type,
        count: all.filter((x) => threadType(x.data["Thread type"]) === type)
          .length,
      }))
      .filter(({ type, count }) => count || type === this.thread);
    return { all: all.length, types };
  }
  group(items: Item[], status: string) {
    return items.filter((x) => x.data.Status === status);
  }
  comments(id: string) {
    return this.store
      .items()
      .filter((x) => x.parent === id)
      .reverse();
  }
  select(id: string) {
    this.visit(toPath({ page: 1, project: id, record: "" }));
  }
  /** What the designer should draw. Any other page forgets it. */
  diagram: Item["data"] = {};
  drawDiagram(diagram: Item["data"]) {
    this.go(5, "new");
    this.diagram = diagram;
  }
  drawn(title: string) {
    this.go(5);
    this.notice.set($localize`Saved ${title}:name:.`);
  }
  removedAsset(title: string) {
    this.go(5);
    history.replaceState(null, "", this.path);
    this.notice.set($localize`Deleted ${title}:name:.`);
  }
  notice = signal("");
  removed(title: string) {
    this.go(0);
    this.selected = "";
    // Going back would lead to the deleted project.
    history.replaceState(null, "", this.path);
    this.notice.set($localize`Deleted ${title}:name:.`);
  }
  go(page: number, record = "") {
    this.visit(toPath({ page, project: this.selected, record }));
  }
  /** The address of what is shown. */
  path = "/projects";
  /** Shows an address as a new step in the history of the browser. */
  visit(path: string) {
    this.show(path);
    if (this.path !== location.pathname) history.pushState(null, "", this.path);
    afterNextRender(
      () => {
        scrollTo(0, 0);
        this.element.nativeElement
          .querySelector<HTMLElement>("main:not([hidden]) h1")
          ?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
  /** The person went back or forward. */
  arrive() {
    if (this.ready()) this.show(location.pathname);
  }
  private show(path: string) {
    this.notice.set("");
    this.searches = [""];
    this.filter = this.thread = "";
    this.diagram = {};
    const settings = path === settingsPath;
    this.account.screen.set(settings ? "preferences" : "login");
    if (!settings) {
      let route = fromPath(path);
      const find = (id: string) =>
        this.store.items().find((item) => item.id === id);
      if (
        !route ||
        (route.page && find(route.project)?.kind !== "Project") ||
        (route.record &&
          !(route.record === "new" && route.page === 5) &&
          (find(route.record)?.parent !== route.project ||
            find(route.record)?.kind !== this.kinds[route.page]))
      ) {
        route = { page: 0, project: "", record: "" };
        this.notice.set($localize`This page does not exist anymore.`);
      }
      this.page = route.page;
      this.opened = route.record;
      // The list of projects keeps the last one at hand.
      if (route.page) this.selected = route.project;
      path = toPath(route);
    }
    this.path = path;
    afterNextRender(
      () => {
        // Small screens scroll the menu, which should show the open page.
        const tab = this.element.nativeElement.querySelector<HTMLElement>(
          "header nav [aria-current]",
        );
        tab?.parentElement?.scrollTo({ left: tab.offsetLeft - 60 });
      },
      { injector: this.injector },
    );
    document.title = [
      ...this.crumbs.map(({ label }) => label).reverse(),
      "Literalo",
    ].join(" · ");
  }
  get crumbs(): Crumb[] {
    const crumbs = [{ label: pages[0], path: "/projects" }];
    if (this.path === settingsPath)
      return [...crumbs, { label: $localize`Settings`, path: settingsPath }];
    const { page, selected: project, project: current, openRecord } = this;
    if (!page || !current) return crumbs;
    const at = (page: number, record = "") => toPath({ page, project, record });
    crumbs.push({ label: current.title, path: at(1) });
    if (page > 1) crumbs.push({ label: pages[page], path: at(page) });
    if (openRecord)
      crumbs.push({ label: openRecord.title, path: at(page, openRecord.id) });
    else if (this.opened === "new")
      crumbs.push({
        label: $localize`New illustration`,
        path: at(page, "new"),
      });
    return crumbs;
  }
  longFields = new Set([
    "Description",
    "Pictures",
    "Locations",
    "Acceptance criteria",
    "Comprehensive description",
    "Plan",
    "Usage",
    "Platform/Compatibility",
    "Tradeoffs",
  ]);
  edit(item?: Item, parent = this.selected, source?: Item, kind = this.kind) {
    this.problem.set("");
    this.draft = item
      ? structuredClone(item)
      : {
          id: crypto.randomUUID(),
          parent: kind === "Project" ? null : parent,
          kind,
          title: source?.title || "",
          revision: 0,
          data:
            kind === "Ticket"
              ? { Status: "Draft" }
              : kind === "Discussion"
                ? { "Thread type": this.thread || defaultThread }
                : {},
        };
    if (source) {
      this.draft.source = source.id;
      this.draft.data["Comprehensive description"] = [
        source.data.Description,
        ...this.comments(source.id).map((x) => x.title),
      ]
        .filter(Boolean)
        .join("\n\n");
    }
    this.guide.reset(this.draft.styleGuide, this.draft.data["Style guide"]);
    const dialog = this.dialog().nativeElement;
    this.editing.set(true);
    dialog.showModal();
    requestAnimationFrame(() => {
      if (!dialog.open) return;
      dialog.querySelector<HTMLElement>('[name="title"]')?.focus();
      dialog.querySelector(".editor-body")?.scrollTo(0, 0);
    });
  }
  setOwner(id?: string) {
    this.setData("Owner", id);
  }
  days = days;
  people = people;
  setData(field: string, value?: string) {
    if (value?.trim()) this.draft.data[field] = value.trim();
    else delete this.draft.data[field];
  }
  formats = formats;
  async attach(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    const draft = this.draft;
    if (file.size > 524288 || !formats.some((t) => t === file.type)) {
      input.value = "";
      this.problem.set(
        $localize`Choose a supported image, PDF or text file up to 512 KiB.`,
      );
      return;
    }
    this.problem.set("");
    this.saving.set(true);
    try {
      draft.file = await readAttachment(file);
    } catch {
      this.problem.set($localize`Unable to read the file.`);
    } finally {
      this.saving.set(false);
    }
  }
  toggle(option: string) {
    const d = this.draft.data;
    const next = availability.filter(
      (x) => !!d.Availability?.split(", ").includes(x) !== (x === option),
    );
    if (next.length) d.Availability = next.join(", ");
    else delete d.Availability;
  }
  undo = signal<Item | null>(null);
  async save(item: Item) {
    if (this.saving() || !item.title.trim()) return;
    this.saving.set(true);
    this.problem.set("");
    this.notice.set("");
    try {
      const body = JSON.stringify(item);
      if (this.previous !== body) {
        this.key = crypto.randomUUID();
        this.previous = body;
      }
      const result = await client.save({ key: this.key, item });
      await this.store.refresh();
      if (result !== "saved") {
        this.problem.set(
          result === "pending"
            ? $localize`Still queued. Retry to check.`
            : $localize`Changed elsewhere. Reopen the latest version.`,
        );
        return;
      }
      this.undo.set(null);
      this.dialog().nativeElement.close();
      if (item.kind === "Project") this.select(item.id);
      if (item.kind === "Ticket" && this.page === 4) this.go(3);
      return true;
    } catch {
      this.problem.set(
        $localize`Could not confirm save. Check the fields and connection, then retry.`,
      );
    } finally {
      this.saving.set(false);
    }
  }
  async move(x: Item, status: string) {
    if (await this.save({ ...x, data: { ...x.data, Status: status } })) {
      this.undo.set({ ...x, revision: x.revision + 1 });
      this.notice.set(
        $localize`Moved ${x.title}:title: to ${label(status)}:status:`,
      );
    }
  }
  dragged = signal("");
  over = signal("");
  /** Text and controls keep the pointer. The rest of a ticket drags it. */
  grab(event: Event) {
    const inside = (event.target as Element).closest(
      ".copy-field, button:not(.link), select, a",
    );
    (event.currentTarget as HTMLElement).draggable =
      this.page === 3 && this.board && !inside;
  }
  drag(event: DragEvent, x: Item) {
    if (!event.dataTransfer || this.saving()) return event.preventDefault();
    event.dataTransfer.effectAllowed = "move";
    // Firefox only drags with data. The type keeps it out of text fields.
    event.dataTransfer.setData("application/x-literalo-ticket", x.id);
    this.dragged.set(x.id);
  }
  hover(event: DragEvent, status: string) {
    if (!this.dragged()) return;
    event.preventDefault();
    this.over.set(status);
  }
  drop(event: DragEvent, status: string) {
    const x = this.store.items().find(({ id }) => id === this.dragged());
    this.release();
    if (!x) return;
    event.preventDefault();
    if (x.data.Status !== status) void this.move(x, status);
  }
  release() {
    this.dragged.set("");
    this.over.set("");
  }
}
