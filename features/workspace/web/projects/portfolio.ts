import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import {
  choices,
  type AssetKey,
  type Attachment,
  type Item,
} from "../../../../packages/shared";
import { examples } from "../editor";
import { fileStorage, label, nameHints } from "../labels";
import { Inline } from "../inline";
import { NoticeBar, RecordEdits } from "../record-edits";
import { Tags } from "../tags";
import { Workspace } from "../workspace";
import { Architecture } from "./architecture";
import { Assets } from "./assets";
import { OwnerPicker } from "./owner";
import { StyleGuideForm } from "./style-guide";
import { StyleGuideFields } from "./style-guide-fields";

type Style = { rows: Item["styleGuide"]; notes?: string };

/** One page for a project. Every value is edited in its place. */
@Component({
  selector: "lit-portfolio",
  imports: [
    Architecture,
    Assets,
    Inline,
    NoticeBar,
    OwnerPicker,
    StyleGuideFields,
    Tags,
  ],
  templateUrl: "./portfolio.html",
})
export class Portfolio {
  store = inject(Workspace);
  project = input.required<Item>();
  label = label;
  choices = choices;
  examples = examples;
  fileStorage = fileStorage;
  nameHint = nameHints.Project;
  releases = ["Stable", "LTS", "Beta", "Alpha"];
  files: AssetKey[] = ["Logo", "Pictures", "Brand book"];
  loading = signal(false);
  logo = computed(() =>
    this.project().assets?.Logo?.find((file) => file.content),
  );
  /** Counts what a deletion takes along. */
  inside = computed(() => {
    const own = this.store
      .items()
      .filter(({ parent }) => parent === this.project().id);
    const count = (kind: Item["kind"]) =>
      own.filter((item) => item.kind === kind).length;
    return {
      features: count("Feature"),
      tickets: count("Ticket"),
      discussions: count("Discussion"),
      assets: count("Asset"),
    };
  });
  deleted = output<string>();
  openAssets = output();
  openAsset = output<string>();
  drawDiagram = output<Item["data"]>();
  removing = signal(false);
  confirmation = signal("");
  confirmed = computed(
    () => this.confirmation().trim() === this.project().title.trim(),
  );
  deleting = signal(false);
  problem = signal("");
  async remove(event: Event) {
    event.preventDefault();
    if (!this.confirmed() || this.deleting()) return;
    const { id, title } = this.project();
    this.deleting.set(true);
    const problem = await this.store.remove(id, title);
    this.deleting.set(false);
    this.problem.set(problem);
    if (!problem) this.deleted.emit(title);
  }
  guide = new StyleGuideForm();
  styling = signal(false);
  edits = new RecordEdits(this.store, () => this.project());
  setFiles(key: AssetKey, files: Attachment[]) {
    return this.edits.edit(
      label(key),
      (item) => item.assets?.[key] ?? [],
      (item, value) => {
        item.assets = { ...item.assets, [key]: value };
      },
      files,
    );
  }
  openStyle() {
    const { styleGuide, data } = this.project();
    this.guide.reset(styleGuide, data["Style guide"]);
    if (!styleGuide?.length) this.guide.add();
    this.styling.set(true);
  }
  async saveStyle(event: Event) {
    event.preventDefault();
    if (this.guide.fields().invalid()) return;
    const kept = this.project().data["Style guide"] !== undefined;
    const saved = await this.edits.edit<Style>(
      label("Style guide"),
      (item) => ({
        rows: item.styleGuide ?? [],
        notes: item.data["Style guide"],
      }),
      (item, { rows, notes }) => {
        item.styleGuide = rows;
        if (notes !== undefined) item.data["Style guide"] = notes;
      },
      {
        rows: this.guide.value(),
        notes: kept ? this.guide.notes().value() : undefined,
      },
    );
    if (saved) this.styling.set(false);
  }
}
