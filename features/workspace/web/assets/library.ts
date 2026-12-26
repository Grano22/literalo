import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { licenseGap, type Item } from "../../../../packages/shared";
import { label } from "../labels";
import { Workspace } from "../workspace";
import { AddAssets } from "./add";
import { diagramName } from "./diagram";
import { fileAddress, kindOfFile, Preview } from "./preview";

/** All assets of a product, and the way to add more. */
@Component({
  selector: "lit-library",
  imports: [AddAssets, Preview],
  templateUrl: "./library.html",
})
export class Library {
  store = inject(Workspace);
  project = input.required<string>();
  view = output<string>();
  draw = output();
  label = label;
  fileAddress = fileAddress;
  kindOfFile = kindOfFile;
  diagramName = diagramName;
  gap = (item: Item) => licenseGap(item.data);
  query = signal("");
  onlyGaps = signal(false);
  all = computed(() =>
    this.store
      .items()
      .filter((x) => x.kind === "Asset" && x.parent === this.project()),
  );
  gaps = computed(() => this.all().filter(this.gap).length);
  shown = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.all().filter(
      (x) =>
        (!this.onlyGaps() || this.gap(x)) &&
        [x.title, x.file?.name, ...Object.values(x.data)]
          .join(" ")
          .toLowerCase()
          .includes(query),
    );
  });
}
