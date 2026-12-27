import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import {
  isDecision,
  isModel,
  licenseGap,
  type Item,
} from "../../../../packages/shared";
import { Chips, countKinds } from "../chips";
import { label } from "../labels";
import { Workspace } from "../workspace";
import { AddAssets } from "./add";
import { diagramName } from "./diagram";
import { fileAddress, kindOfFile, Preview } from "./preview";

/** The chips in their order. Every asset has exactly one kind. */
const kinds: [string, string][] = [
  ["decision", $localize`Decisions`],
  ["diagram", $localize`Diagrams`],
  ["picture", $localize`Pictures`],
  ["model", $localize`3D models`],
  ["pdf", $localize`PDF`],
  ["text", $localize`Texts`],
  ["font", $localize`Fonts`],
];
function kindOf({ data, file }: Item) {
  const type = file?.type ?? "";
  if (isDecision(data)) return "decision";
  if (data["Diagram type"]) return "diagram";
  if (type.startsWith("image/")) return "picture";
  if (isModel(type)) return "model";
  if (type === "application/pdf") return "pdf";
  return type.startsWith("font/") ? "font" : "text";
}

/** All assets of a product, and the way to add more. */
@Component({
  selector: "lit-library",
  imports: [AddAssets, Chips, Preview],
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
  chips = computed(() => countKinds(this.all().map(kindOf), kinds));
  private chosen = viewChild.required(Chips);
  gaps = computed(() => this.all().filter(this.gap).length);
  shown = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.all().filter(
      (x) =>
        this.chosen().shows(kindOf(x)) &&
        (!this.onlyGaps() || this.gap(x)) &&
        [x.title, x.file?.name, ...Object.values(x.data)]
          .join(" ")
          .toLowerCase()
          .includes(query),
    );
  });
}
