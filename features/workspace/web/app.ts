import { Settings } from "./settings";
import { Accounts, AgentApproval, SelfRegistration } from "../../mcp/web";
import { Workspace, client, type OwnerAccount } from "./workspace";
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
import { FormField } from "@angular/forms/signals";
import { StyleGuideForm } from "./projects/style-guide";
import { Assets } from "./projects/assets";
import {
  assetKey,
  assetKeys,
  type Attachment,
  type AssetKey,
} from "../../../packages/shared";
import { Tags, splitTags } from "./tags";
import { examples, optionIcon } from "./editor";
import { NgTemplateOutlet } from "@angular/common";
import {
  Component,
  inject,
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
  statuses,
  type Item,
  type Kind,
} from "../../../packages/shared";

@Component({
  selector: "lit-app",
  imports: [
    Settings,
    EmailSettings,
    EmailOutbox,
    AccountSync,
    Accounts,
    AgentApproval,
    SelfRegistration,
    AccountPanel,
    FormField,
    Assets,
    Tags,
    FormsModule,
    NgTemplateOutlet,
  ],
  templateUrl: "./app.html",
})
export class App {
  store = inject(Workspace);
  pages = pages;
  emptyPages = emptyPages;
  newKind = newKind;
  editKind = editKind;
  nameHints = nameHints;
  spoken = spoken;
  label = label;
  display = display;
  fileStorage = fileStorage;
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
  ownerQuery = signal("");
  ownerSelected = signal<OwnerAccount | null>(null);
  ownerSuggestions = signal<OwnerAccount[]>([]);
  ownerExpanded = signal(false);
  ownerActiveIndex = signal(-1);
  ownerStatus = signal("");
  private ownerTimer: ReturnType<typeof setTimeout> | undefined;
  private ownerRequest = 0;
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
          $localize`Could not load the workspace. Reload to reconnect.`,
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
    this.resetOwnerPicker(
      this.draft.kind === "Project" ? this.draft.data.Owner : undefined,
    );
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
  private resetOwnerPicker(id?: string) {
    clearTimeout(this.ownerTimer);
    this.ownerRequest++;
    this.ownerQuery.set("");
    this.ownerSuggestions.set([]);
    this.ownerExpanded.set(false);
    this.ownerActiveIndex.set(-1);
    this.ownerStatus.set("");
    this.ownerSelected.set(null);
    if (id) {
      const known = this.store.ownerAccounts()[id];
      if (known) this.ownerSelected.set(known);
      else {
        this.ownerSelected.set({
          id,
          name: $localize`Loading account…`,
          email: "",
        });
        void this.lookupOwner(id);
      }
    }
  }
  private async lookupOwner(id: string) {
    try {
      const response = await fetch(
        "/accounts/search?" + new URLSearchParams({ id }),
      );
      if (!response.ok) throw new Error("Account lookup failed");
      const users: OwnerAccount[] = await response.json();
      this.store.rememberOwners(users);
      if (this.draft?.kind !== "Project" || this.draft.data.Owner !== id)
        return;
      if (users[0]) this.ownerSelected.set(users[0]);
      else {
        delete this.draft.data.Owner;
        this.ownerSelected.set(null);
        this.ownerStatus.set($localize`This owner is no longer available.`);
      }
    } catch {
      if (this.draft?.kind === "Project" && this.draft.data.Owner === id) {
        this.ownerSelected.set(null);
        this.ownerStatus.set($localize`Could not load this owner.`);
      }
    }
  }
  searchOwner(query: string) {
    this.ownerQuery.set(query);
    this.ownerSelected.set(null);
    if (this.draft.kind === "Project") delete this.draft.data.Owner;
    this.ownerSuggestions.set([]);
    this.ownerActiveIndex.set(-1);
    this.ownerStatus.set("");
    clearTimeout(this.ownerTimer);
    const request = ++this.ownerRequest;
    const value = query.trim();
    this.ownerExpanded.set(value.length >= 2);
    if (value.length < 2) return;
    this.ownerStatus.set($localize`Searching accounts…`);
    this.ownerTimer = setTimeout(async () => {
      try {
        const response = await fetch(
          "/accounts/search?" + new URLSearchParams({ q: value }),
        );
        if (!response.ok) throw new Error("Account search failed");
        const users: OwnerAccount[] = await response.json();
        if (request !== this.ownerRequest) return;
        this.store.rememberOwners(users);
        this.ownerSuggestions.set(users);
        this.ownerStatus.set(
          users.length
            ? $localize`Matching accounts: ${users.length}:count:`
            : $localize`No matching accounts.`,
        );
      } catch {
        if (request === this.ownerRequest)
          this.ownerStatus.set($localize`Could not load account suggestions.`);
      }
    }, 250);
  }
  selectOwner(user: OwnerAccount) {
    clearTimeout(this.ownerTimer);
    this.ownerRequest++;
    this.store.rememberOwners([user]);
    this.draft.data.Owner = user.id;
    this.ownerSelected.set(user);
    this.ownerQuery.set("");
    this.ownerSuggestions.set([]);
    this.ownerExpanded.set(false);
    this.ownerActiveIndex.set(-1);
    this.ownerStatus.set("");
  }
  clearOwner() {
    clearTimeout(this.ownerTimer);
    this.ownerRequest++;
    if (this.draft.kind === "Project") delete this.draft.data.Owner;
    this.ownerSelected.set(null);
    this.ownerQuery.set("");
    this.ownerSuggestions.set([]);
    this.ownerExpanded.set(false);
    this.ownerActiveIndex.set(-1);
    this.ownerStatus.set("");
  }
  ownerKeydown(event: KeyboardEvent) {
    const count = this.ownerSuggestions().length;
    if (event.key === "ArrowDown" && count) {
      event.preventDefault();
      this.ownerExpanded.set(true);
      this.ownerActiveIndex.set((this.ownerActiveIndex() + 1) % count);
    } else if (event.key === "ArrowUp" && count) {
      event.preventDefault();
      this.ownerExpanded.set(true);
      this.ownerActiveIndex.set(
        this.ownerActiveIndex() <= 0 ? count - 1 : this.ownerActiveIndex() - 1,
      );
    } else if (
      event.key === "Enter" &&
      this.ownerExpanded() &&
      this.ownerActiveIndex() >= 0
    ) {
      event.preventDefault();
      this.selectOwner(this.ownerSuggestions()[this.ownerActiveIndex()]);
    } else if (event.key === "Escape") {
      this.ownerExpanded.set(false);
      this.ownerActiveIndex.set(-1);
    }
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
    const reader = new FileReader();
    this.saving.set(true);
    reader.onload = () =>
      (draft.file = {
        name: file.name,
        type: file.type as (typeof formats)[number],
        content: String(reader.result).split(",")[1],
      });
    reader.onerror = () =>
      this.problem.set($localize`Unable to read the file.`);
    reader.onloadend = () => this.saving.set(false);
    reader.readAsDataURL(file);
  }
  async download(file: NonNullable<Item["file"]>, id: string) {
    const a = document.createElement("a");
    let blob: Blob;
    if (file.content) {
      blob = new Blob(
        [Uint8Array.from(atob(file.content), (c) => c.charCodeAt(0))],
        { type: "application/octet-stream" },
      );
    } else if (file.blob) {
      try {
        const res = await fetch(
          "/attachments/" + encodeURIComponent(id) + "/" + file.blob,
        );
        if (!res.ok) throw Error();
        blob = await res.blob();
      } catch {
        this.store.error.set(
          $localize`The external attachment is unavailable. Try again when storage is online.`,
        );
        return;
      }
    } else return;
    a.href = URL.createObjectURL(blob);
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
    if (await this.save({ ...x, data: { ...x.data, Status: status } }))
      this.undo.set({ ...x, revision: x.revision + 1 });
  }
}
