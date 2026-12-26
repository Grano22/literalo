import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import {
  assetFormats,
  licenseGap,
  type Item,
} from "../../../../packages/shared";
import { label, spoken } from "../labels";
import { Workspace } from "../workspace";
import { License } from "./license";
import { fileAddress, kindOfFile, Preview } from "./preview";
import { Staging } from "./staging";

/** All assets of a product, and the way to add more. */
@Component({
  selector: "lit-library",
  imports: [License, Preview],
  templateUrl: "./library.html",
})
export class Library {
  store = inject(Workspace);
  project = input.required<string>();
  view = output<string>();
  draw = output();
  label = label;
  spoken = spoken;
  fileAddress = fileAddress;
  kindOfFile = kindOfFile;
  gap = (item: Item) => licenseGap(item.data);
  accept = [...assetFormats, ".zip", ".md", ".csv"].join(",");
  staging = new Staging(this.store);
  license = signal("");
  author = signal("");
  source = signal("");
  over = signal(false);
  query = signal("");
  onlyGaps = signal(false);
  message = signal("");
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
  choose(picker: HTMLInputElement) {
    const files = [...(picker.files ?? [])];
    picker.value = "";
    void this.staging.add(files);
  }
  drop(event: DragEvent) {
    event.preventDefault();
    this.over.set(false);
    void this.staging.add([...(event.dataTransfer?.files ?? [])]);
  }
  async fetch(event: Event, address: HTMLInputElement) {
    event.preventDefault();
    if (
      address.value.trim() &&
      (await this.staging.fetch(address.value.trim()))
    )
      address.value = "";
  }
  async save(event: Event) {
    event.preventDefault();
    this.message.set("");
    const data: Item["data"] = {};
    if (this.license()) data.License = this.license();
    if (this.author().trim()) data.Author = this.author().trim();
    if (this.source().trim()) data.Source = this.source().trim();
    const saved = await this.staging.save(this.project(), data);
    if (saved) this.message.set($localize`Added to assets: ${saved}:count:`);
    // Another batch usually comes from someone else.
    if (!this.staging.files().length)
      for (const field of [this.license, this.author, this.source])
        field.set("");
  }
}
