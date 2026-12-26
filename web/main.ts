import { Account, AccountPanel } from "./account";
import { FormField } from "@angular/forms/signals";
import { StyleGuideForm } from "./style-guide";
import { Assets } from "./assets";
import {
  assetKey,
  assetKeys,
  type Attachment,
  type AssetKey,
} from "../packages/shared";
import { Tags, splitTags } from "./tags";
import { examples, optionIcon } from "./editor";
import { NgTemplateOutlet } from "@angular/common";
import {
  Component,
  Injectable,
  inject,
  signal,
  ElementRef,
  viewChild,
} from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { FormsModule } from "@angular/forms";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import {
  contract,
  formats,
  fields,
  availability,
  choices,
  statuses,
  type Item,
  type Kind,
} from "../packages/shared";

const client: ContractRouterClient<typeof contract> = createORPCClient(
  new RPCLink({ url: location.origin + "/rpc" }),
);
@Injectable({ providedIn: "root" })
class Workspace {
  items = signal<Item[]>([]);
  error = signal("");
  sequence = 0;
  async refresh() {
    const n = ++this.sequence;
    const result = await client.list();
    if (n === this.sequence) this.items.set(result.items);
    return result.current;
  }
  async open() {
    const current = await this.refresh();
    const stream = new EventSource("/events");
    stream.onmessage = () =>
      this.refresh()
        .then(() => this.error.set(""))
        .catch(() => this.error.set("Refresh failed"));
    stream.onerror = async () => {
      this.error.set("Reconnecting…");
      const result = await fetch("/account").catch(() => null);
      if (result?.ok && !(await result.json()).user) location.reload();
    };
    return current;
  }
}
@Component({
  selector: "lit-app",
  imports: [
    AccountPanel,
    FormField,
    Assets,
    Tags,
    FormsModule,
    NgTemplateOutlet,
  ],
  templateUrl: "./app.html",
})
class App {
  store = inject(Workspace);
  pages = [
    "Projects",
    "Project Portfolio",
    "Features",
    "Tickets",
    "Discussions",
  ];
  kinds: Kind[] = ["Project", "Project", "Feature", "Ticket", "Discussion"];
  page = 0;
  selected = "";
  ready = signal(false);
  dialog = viewChild.required<ElementRef<HTMLDialogElement>>("editor");
  draft!: Item;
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
  optionIcon = optionIcon;
  availability = availability;
  statuses = statuses;
  query = "";
  filter = "";
  board = true;
  saving = signal(false);
  problem = signal("");
  key = "";
  previous = "";
  account = inject(Account);
  constructor() {
    this.account
      .init()
      .then(async (user) => {
        if (!user) return;
        return this.store.open().then((id) => {
          if (id) this.select(id);
          this.ready.set(true);
        });
      })
      .catch(() =>
        this.account.error.set(
          "Could not load the workspace. Reload to reconnect.",
        ),
      );
  }
  get project() {
    return this.store.items().find((x) => x.id === this.selected);
  }
  get kind() {
    return this.kinds[this.page];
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
    return [text, ...names, ...(styles ?? [])].join(" ");
  }
  get records() {
    return this.store
      .items()
      .filter(
        (x) =>
          x.kind === this.kind &&
          (this.page === 1
            ? x.id === this.selected
            : x.parent === (this.selected || null) || this.page === 0) &&
          this.searchText(x)
            .toLowerCase()
            .includes(this.query.trim().toLowerCase()),
      );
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
    this.selected = id;
    this.go(1);
  }
  go(i: number) {
    this.page = i;
    this.query = this.filter = "";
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
          data: kind === "Ticket" ? { Status: "Draft" } : {},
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
    dialog.showModal();
    requestAnimationFrame(() => {
      if (!dialog.open) return;
      dialog.querySelector<HTMLElement>('[name="title"]')?.focus();
      dialog.querySelector(".editor-body")?.scrollTo(0, 0);
    });
  }
  formats = formats;
  async attach(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    const draft = this.draft;
    if (file.size > 524288 || !formats.some((t) => t === file.type)) {
      input.value = "";
      this.problem.set(
        "Choose a supported image, PDF or text file up to 512 KiB.",
      );
      return;
    }
    this.problem.set("");
    const reader = new FileReader();
    this.saving.set(true);
    reader.onload = () =>
      (draft.file = {
        name: file.name,
        type: file.type as (typeof formats)[number],
        content: String(reader.result).split(",")[1],
      });
    reader.onerror = () => this.problem.set("Unable to read the file.");
    reader.onloadend = () => this.saving.set(false);
    reader.readAsDataURL(file);
  }
  download(file: NonNullable<Item["file"]>) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([Uint8Array.from(atob(file.content), (c) => c.charCodeAt(0))], {
        type: "application/octet-stream",
      }),
    );
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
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
            ? "Still queued. Retry to check."
            : "Changed elsewhere. Reopen the latest version.",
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
        "Could not confirm save. Check the fields and connection, then retry.",
      );
    } finally {
      this.saving.set(false);
    }
  }
  async move(x: Item, status: string) {
    if (await this.save({ ...x, data: { ...x.data, Status: status } }))
      this.undo.set({ ...x, revision: x.revision + 1 });
  }
}
bootstrapApplication(App);
