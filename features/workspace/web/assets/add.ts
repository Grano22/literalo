import { Component, inject, input, output, signal } from "@angular/core";
import {
  assetFormats,
  modelEndings,
  textEndings,
  type Item,
} from "../../../../packages/shared";
import { label, spoken } from "../labels";
import { Workspace } from "../workspace";
import { License } from "./license";
import { kindOfFile, Preview } from "./preview";
import { Staging } from "./staging";

/** Collects files from the device or the web, and saves them with rights. */
@Component({
  selector: "lit-add-assets",
  imports: [License, Preview],
  templateUrl: "./add.html",
})
export class AddAssets {
  project = input.required<string>();
  /** Values that all saved assets get, such as the type of a diagram. */
  extra = input<Item["data"]>({});
  draw = output();
  label = label;
  spoken = spoken;
  kindOfFile = kindOfFile;
  accept = [
    ...assetFormats,
    ...["zip", ...textEndings, ...Object.keys(modelEndings)].map(
      (x) => "." + x,
    ),
  ].join(",");
  staging = new Staging(inject(Workspace));
  license = signal("");
  author = signal("");
  source = signal("");
  over = signal(false);
  message = signal("");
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
    const data = { ...this.extra() };
    if (this.license()) data.License = this.license();
    if (this.author().trim()) data.Author = this.author().trim();
    if (this.source().trim()) data.Source = this.source().trim();
    const saved = await this.staging.save(this.project(), data);
    if (saved.length)
      this.message.set($localize`Added to assets: ${saved.length}:count:`);
    // Another batch usually comes from someone else.
    if (!this.staging.files().length)
      for (const field of [this.license, this.author, this.source])
        field.set("");
  }
}
