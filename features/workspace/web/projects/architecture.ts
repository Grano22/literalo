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
  decisionType,
  diagramGroups,
  isDecision,
  type DiagramType,
  type Item,
} from "../../../../packages/shared";
import { AddAssets } from "../assets/add";
import { DiagramFields, diagramName } from "../assets/diagram";
import { fileAddress, kindOfFile, Preview } from "../assets/preview";
import { Chips, countKinds } from "../chips";
import { label } from "../labels";
import { Workspace } from "../workspace";

/** Diagrams and decision records of a product, by what they explain. */
@Component({
  selector: "lit-architecture",
  imports: [AddAssets, Chips, DiagramFields, Preview],
  template: `
    <div class="panel-head">
      <h2 i18n>Architecture</h2>
      @if (adding()) {
        <button type="button" class="soft" (click)="adding.set(false)" i18n>
          Close
        </button>
      } @else {
        <div class="panel-actions">
          <button type="button" class="soft" (click)="add(firstType)" i18n>
            Add diagram
          </button>
          <button type="button" class="soft" (click)="add(decisionType)" i18n>
            Add decision (ADR)
          </button>
        </div>
      }
    </div>
    @if (adding()) {
      <div class="diagram-add">
        @if (data()["Diagram type"] === decisionType) {
          <p class="hint" i18n>
            Decision records say why the product is built as it is. Add them as
            Markdown, PDF, text or a picture.
          </p>
        } @else {
          <lit-diagram-fields
            [live]="true"
            [data]="data()"
            (changed)="data.set($event)"
          />
        }
        <lit-add-assets
          [project]="project()"
          [extra]="data()"
          (draw)="draw.emit(data())"
        />
      </div>
    }
    <lit-chips
      name="Kinds of diagrams"
      i18n-name
      [chips]="chips()"
      [scope]="project()"
    />
    <div class="diagram-groups">
      @for (group of shown(); track group.name) {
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
                    isDecision(item.data)
                      ? kindOfFile(item.file?.type)
                      : diagramName(item.data)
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
            that explains how this product is built, and the decisions behind
            it.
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
  isDecision = isDecision;
  kindOfFile = kindOfFile;
  fileAddress = fileAddress;
  adding = signal(false);
  data = signal<Item["data"]>({ "Diagram type": "High-level design" });
  readonly decisionType = decisionType;
  readonly firstType = "High-level design";
  add(type: DiagramType) {
    this.data.set({ "Diagram type": type });
    this.adding.set(true);
  }
  private chosen = viewChild.required(Chips);
  chips = computed(() =>
    countKinds(
      this.groups().flatMap(({ name, items }) => items.map(() => name)),
      Object.keys(diagramGroups).map((name) => [name, label(name)]),
    ),
  );
  shown = computed(() =>
    this.groups().filter(({ name }) => this.chosen().shows(name)),
  );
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
            .sort(
              (a, b) =>
                place(a) - place(b) ||
                // Decision records have numbers.
                (isDecision(a.data)
                  ? a.title.localeCompare(b.title, undefined, { numeric: true })
                  : 0),
            ),
        };
      })
      .filter(({ items }) => items.length);
  });
}
