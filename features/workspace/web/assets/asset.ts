import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { isModel, licenseGap, type Item } from "../../../../packages/shared";
import { examples } from "../editor";
import { label, nameHints } from "../labels";
import { Inline } from "../inline";
import { NoticeBar, RecordEdits } from "../record-edits";
import { Tags } from "../tags";
import { ModelViewer } from "../models/viewer";
import { DocumentText } from "../documents/text";
import { Pdf } from "../documents/pdf";
import { PhotoViewer } from "../photos/viewer";
import { Workspace } from "../workspace";
import { Designer } from "../drawing/designer";
import { License } from "./license";
import { DiagramFields } from "./diagram";
import { fileAddress, kindOfFile, Preview } from "./preview";

/** One asset with its rights. Every value is edited in its place. */
@Component({
  selector: "lit-asset",
  imports: [
    DiagramFields,
    Designer,
    Inline,
    License,
    DocumentText,
    ModelViewer,
    NoticeBar,
    Pdf,
    PhotoViewer,
    Preview,
    Tags,
  ],
  templateUrl: "./asset.html",
})
export class AssetPage {
  store = inject(Workspace);
  asset = input.required<Item>();
  project = input.required<Item>();
  deleted = output<string>();
  /** The board is open, to change it or only to show it. */
  drawing = signal<boolean | "show">(false);
  /** The beginning of a text file, such as the source of a diagram. */
  text = signal("");
  isMarkdown = computed(() => /\.md$/i.test(this.asset().file?.name ?? ""));
  /** Shows Markdown as it was written. */
  source = signal(false);
  constructor() {
    effect(async () => {
      const { file } = this.asset();
      const address = fileAddress(this.asset());
      if (file?.type !== "text/plain") return this.text.set("");
      const response = await fetch(address).catch(() => null);
      const text = response?.ok ? await response.text() : "";
      if (address === fileAddress(this.asset()))
        this.text.set(text.slice(0, 200_000));
    });
  }
  setDiagram(data: Item["data"]) {
    const pick = (from: Item["data"]) =>
      ["Diagram type", "Custom type"].map((field) => from[field] ?? "");
    return this.edits.edit(
      label("Diagram type"),
      (item) => pick(item.data),
      (item, values) =>
        ["Diagram type", "Custom type"].forEach((field, i) => {
          if (values[i]) item.data[field] = values[i];
          else delete item.data[field];
        }),
      pick(data),
    );
  }
  label = label;
  examples = examples;
  nameHint = nameHints.Asset;
  isModel = isModel;
  fileAddress = fileAddress;
  kindOfFile = kindOfFile;
  gap = computed(() => licenseGap(this.asset().data));
  edits = new RecordEdits(this.store, () => this.asset());
  removing = signal(false);
  deleting = signal(false);
  problem = signal("");
  async remove() {
    if (this.deleting()) return;
    const { id, title } = this.asset();
    this.deleting.set(true);
    const problem = await this.store.remove(id, title);
    this.deleting.set(false);
    this.problem.set(problem);
    if (!problem) this.deleted.emit(title);
  }
}
