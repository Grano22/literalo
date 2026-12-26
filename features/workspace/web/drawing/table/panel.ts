import { Component, computed, input, output } from "@angular/core";
import type { TableData } from "../../../../../packages/shared/table";
import { Swatches, type Swatch } from "../parts";
import { tableText, type Table, type TextLook } from "./layout";
import { TableText } from "./text-fields";
import { bandOf, tintOf } from "./look";

type Choice<K extends keyof TableData> = { value: TableData[K]; name: string };

/** The look of a whole table. */
@Component({
  selector: "lit-table-panel",
  imports: [Swatches, TableText],
  template: `
    <h2 i18n>Color</h2>
    <lit-swatches
      name="Color"
      i18n-name
      [colors]="colors()"
      [value]="tint()"
      (pick)="change.emit({ tint: $event })"
    />
    <h2 i18n>Headers</h2>
    <div class="table-checks">
      <label class="switch-line">
        <input
          #head
          type="checkbox"
          class="form-checkbox"
          [checked]="!!table().head"
          (change)="change.emit({ head: head.checked || undefined })"
        />
        <ng-container i18n>First row</ng-container>
      </label>
      <label class="switch-line">
        <input
          #side
          type="checkbox"
          class="form-checkbox"
          [checked]="!!table().side"
          (change)="change.emit({ side: side.checked || undefined })"
        />
        <ng-container i18n>First column</ng-container>
      </label>
      <label class="switch-line">
        <input
          #foot
          type="checkbox"
          class="form-checkbox"
          [checked]="!!table().foot"
          (change)="change.emit({ foot: foot.checked || undefined })"
        />
        <ng-container i18n>Last row is a total</ng-container>
      </label>
    </div>
    @if (table().head) {
      <div
        class="choices"
        role="group"
        aria-label="Look of the header"
        i18n-aria-label
      >
        @for (x of heads; track x.name) {
          <button
            type="button"
            [attr.aria-pressed]="table().headLook === x.value"
            (click)="change.emit({ headLook: x.value })"
          >
            {{ x.name }}
          </button>
        }
      </div>
    }
    <details class="figure-group">
      <summary i18n>Text</summary>
      <lit-table-text
        [own]="text()"
        [shown]="shown()"
        [colors]="colors()"
        (change)="write.emit($event)"
      />
    </details>
    <h2 id="table-bands" i18n>Stripes</h2>
    <div class="choices" role="group" aria-labelledby="table-bands">
      @for (x of bands; track x.name) {
        <button
          type="button"
          [attr.aria-pressed]="table().banded === x.value"
          (click)="change.emit({ banded: x.value })"
        >
          {{ x.name }}
        </button>
      }
    </div>
    @if (table().banded) {
      <lit-swatches
        name="Color of the stripes"
        i18n-name
        empty="Automatic"
        i18n-empty
        [colors]="fills()"
        [value]="table().band"
        (pick)="change.emit({ band: $event || undefined })"
      />
    }
    <h2 id="table-lines" i18n>Lines</h2>
    <div class="choices" role="group" aria-labelledby="table-lines">
      @for (x of lines; track x.name) {
        <button
          type="button"
          [attr.aria-pressed]="(table().lines ?? 'all') === x.value"
          (click)="change.emit({ lines: x.value })"
        >
          {{ x.name }}
        </button>
      }
    </div>
    <h2 id="table-density" i18n>Row height</h2>
    <div class="choices" role="group" aria-labelledby="table-density">
      @for (x of densities; track x.name) {
        <button
          type="button"
          [attr.aria-pressed]="table().density === x.value"
          (click)="change.emit({ density: x.value })"
        >
          {{ x.name }}
        </button>
      }
    </div>
    <label class="switch-line">
      <input
        #round
        type="checkbox"
        class="form-checkbox"
        [checked]="!!table().round"
        (change)="change.emit({ round: round.checked || undefined })"
      />
      <ng-container i18n>Round corners</ng-container>
    </label>
    <details class="figure-group">
      <summary i18n>Background</summary>
      <lit-swatches
        name="Background"
        i18n-name
        empty="Automatic"
        i18n-empty
        [colors]="fills()"
        [value]="table().fill"
        (pick)="change.emit({ fill: $event || undefined })"
      />
    </details>
    <button type="button" class="soft" (click)="markdown.emit()" i18n>
      Copy as Markdown
    </button>
    <p class="hint" i18n>
      Drag the bars at the edges to move rows and columns. Between two bars you
      can add one.
    </p>
  `,
})
export class TablePanel {
  table = input.required<Table>();
  colors = input.required<Swatch[]>();
  fills = input.required<Swatch[]>();
  change = output<Partial<TableData>>();
  /** Changes how the text of the whole table looks. */
  write = output<TextLook>();
  markdown = output();
  text = computed(() => tableText(this.table()));
  shown = computed(
    () => ({ align: "left", long: "wrap", ...this.text() }) as const,
  );
  tint = computed(() => tintOf(this.table()));
  band = computed(() => bandOf(this.table()));
  heads: Choice<"headLook">[] = [
    { value: undefined, name: $localize`Full color` },
    { value: "light", name: $localize`Light` },
    { value: "plain", name: $localize`Only a line` },
  ];
  bands: Choice<"banded">[] = [
    { value: undefined, name: $localize`None` },
    { value: "odd", name: $localize`Odd rows` },
    { value: "even", name: $localize`Even rows` },
    { value: "columns", name: $localize`Columns` },
  ];
  lines: Choice<"lines">[] = [
    { value: "all", name: $localize`All` },
    { value: "rows", name: $localize`Rows` },
    { value: "columns", name: $localize`Columns` },
    { value: "outside", name: $localize`Outside` },
    { value: "none", name: $localize`None` },
  ];
  densities: Choice<"density">[] = [
    { value: "compact", name: $localize`Low` },
    { value: undefined, name: $localize`Medium` },
    { value: "airy", name: $localize`High` },
  ];
}
