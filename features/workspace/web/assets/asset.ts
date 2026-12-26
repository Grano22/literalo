import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { licenseGap, type Item } from "../../../../packages/shared";
import { examples } from "../editor";
import { label, nameHints } from "../labels";
import { Inline } from "../inline";
import { NoticeBar, RecordEdits } from "../record-edits";
import { Tags } from "../tags";
import { Workspace } from "../workspace";
import { Designer } from "../drawing/designer";
import { License } from "./license";
import { fileAddress, kindOfFile, Preview } from "./preview";

/** One asset with its rights. Every value is edited in its place. */
@Component({
  selector: "lit-asset",
  imports: [Designer, Inline, License, NoticeBar, Preview, Tags],
  templateUrl: "./asset.html",
})
export class AssetPage {
  store = inject(Workspace);
  asset = input.required<Item>();
  project = input.required<Item>();
  deleted = output<string>();
  drawing = signal(false);
  label = label;
  examples = examples;
  nameHint = nameHints.Asset;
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
