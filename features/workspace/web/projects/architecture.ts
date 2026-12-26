import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import {
  diagramGroups,
  type DiagramType,
  type Item,
} from "../../../../packages/shared";
import { AddAssets } from "../assets/add";
import { DiagramFields, diagramName } from "../assets/diagram";
import { fileAddress, Preview } from "../assets/preview";
import { label } from "../labels";
import { Workspace } from "../workspace";

/** The diagrams of a product, grouped by what they explain. */
@Component({
  selector: "lit-architecture",
  imports: [AddAssets, DiagramFields, Preview],
  template: `
    <div class="panel-head">
      <h2 i18n>Architecture</h2>
      <button type="button" class="soft" (click)="adding.set(!adding())">
        @if (adding()) {
          <ng-container i18n>Close</ng-container>
        } @else {
          <ng-container i18n>Add diagram</ng-container>
        }
      </button>
    </div>
    @if (adding()) {
      <div class="diagram-add">
        <lit-diagram-fields
          [live]="true"
          [data]="data()"
          (changed)="data.set($event)"
        />
        <lit-add-assets
          [project]="project()"
          [extra]="data()"
          (draw)="draw.emit(data())"
        />
      </div>
    }
    <div class="diagram-groups">
      @for (group of groups(); track group.name) {
        <section [attr.aria-label]="label(group.name)">
          <h3>{{ label(group.name) }}</h3>
          <ul class="asset-grid diagrams">
            @for (item of group.items; track item.id) {
              <li>
                <button
                  type="button"
                  class="asset-card"
                  (click)="view.emit(item.id)"
                >
                  <lit-preview
                    [type]="item.file?.type ?? ''"
                    [address]="fileAddress(item)"
                  />
                  <strong>{{ item.title }}</strong>
                  <span class="asset-license">{{
                    diagramName(item.data)
                  }}</span>
                </button>
              </li>
            }
          </ul>
        </section>
      } @empty {
        @if (!adding()) {
          <p class="hint" i18n>
            High-level design, C4 model, sequences, data and any other diagram
            that explains how this product is built.
          </p>
        }
      }
    </div>
  `,
})
export class Architecture {
  private store = inject(Workspace);
  project = input.required<string>();
  view = output<string>();
  draw = output<Item["data"]>();
  label = label;
  diagramName = diagramName;
  fileAddress = fileAddress;
  adding = signal(false);
  data = signal<Item["data"]>({ "Diagram type": "High-level design" });
  groups = computed(() => {
    const diagrams = this.store
      .items()
      .filter(
        (x) =>
          x.kind === "Asset" &&
          x.parent === this.project() &&
          x.data["Diagram type"],
      );
    return Object.entries(diagramGroups)
      .map(([name, types]) => {
        const place = (x: Item) =>
          (types as readonly DiagramType[]).indexOf(
            x.data["Diagram type"] as DiagramType,
          );
        return {
          name,
          items: diagrams
            .filter((x) => place(x) >= 0)
            .sort((a, b) => place(a) - place(b)),
        };
      })
      .filter(({ items }) => items.length);
  });
}
