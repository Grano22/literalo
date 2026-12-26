import { Component, input, output } from "@angular/core";
import { AlignFields } from "../align";
import { fonts, loadFont } from "../fonts";
import { Icon, Swatches, type IconName, type Swatch } from "../parts";
import { standard, type TextLook } from "./layout";
import type { Long } from "./overflow";

type Mark = "bold" | "italic" | "underline" | "strike";

/** How text looks: of a whole table, or of cells that differ from it. */
@Component({
  selector: "lit-table-text",
  imports: [AlignFields, Icon, Swatches],
  template: `
    <div class="size-fields font-fields">
      <label>
        <ng-container i18n>Font</ng-container>
        <select
          #font
          class="form-select"
          [value]="own().font ?? ''"
          (change)="pick(font.value)"
        >
          @if (cells()) {
            <option value="" [selected]="!own().font" i18n>Automatic</option>
          }
          <option
            [value]="cells() ? standard : ''"
            [selected]="cells() ? own().font === standard : !own().font"
            i18n
          >
            Standard
          </option>
          @for (x of fonts; track x.id) {
            <option [value]="x.id" [selected]="own().font === x.id">
              {{ x.id }}
            </option>
          }
        </select>
      </label>
      <label>
        <ng-container i18n>Size</ng-container>
        <input
          #size
          class="form-input"
          type="number"
          min="4"
          max="400"
          [required]="!cells()"
          [placeholder]="round(shown().size)"
          [value]="own().size ? round(own().size) : ''"
          (change)="resize(size)"
        />
      </label>
    </div>
    <div class="choices" role="group" aria-label="Text style" i18n-aria-label>
      @for (x of marks; track x.key) {
        <button
          type="button"
          class="icon-button"
          [title]="x.name"
          [attr.aria-label]="x.name"
          [attr.aria-pressed]="!!shown()[x.key]"
          (click)="mark(x.key)"
        >
          <lit-icon [name]="x.icon" />
        </button>
      }
    </div>
    <lit-align
      [align]="shown().align"
      [vertical]="shown().vertical"
      [boxed]="true"
      (change)="change.emit($event)"
    />
    <label class="long-field">
      <ng-container i18n>Long text</ng-container>
      <select
        #long
        class="form-select"
        (change)="change.emit({ long: asLong(long.value) })"
      >
        @if (cells()) {
          <option value="" [selected]="!own().long" i18n>Automatic</option>
        }
        @for (x of longs; track x.value) {
          <option
            [value]="x.value"
            [selected]="(cells() ? own().long : shown().long) === x.value"
          >
            {{ x.name }}
          </option>
        }
      </select>
    </label>
    @if (shown().long === "trim" || shown().long === "cut") {
      <p class="hint" i18n>A higher row shows more lines.</p>
    }
    <p class="field-name" aria-hidden="true" i18n>Text color</p>
    <lit-swatches
      name="Text color"
      i18n-name
      empty="Automatic"
      i18n-empty
      [colors]="colors()"
      [value]="own().color"
      (pick)="change.emit({ color: $event || undefined })"
    />
    @if (cells() && differs()) {
      <button type="button" class="soft" (click)="reset.emit()" i18n>
        Same text as the table
      </button>
    }
  `,
})
export class TableText {
  /** What is set here, and what can be seen, wherever that is set. */
  own = input.required<TextLook>();
  shown = input.required<TextLook>();
  /** Chosen cells follow the table in everything that is not set. */
  cells = input(false);
  colors = input.required<Swatch[]>();
  change = output<TextLook>();
  reset = output();
  fonts = fonts;
  standard = standard;
  marks: { key: Mark; name: string; icon: IconName }[] = [
    { key: "bold", name: $localize`Bold`, icon: "bold" },
    { key: "italic", name: $localize`Italic`, icon: "italic" },
    { key: "underline", name: $localize`Underlined`, icon: "underline" },
    { key: "strike", name: $localize`Struck through`, icon: "strike" },
  ];
  longs: { value: Long; name: string }[] = [
    { value: "wrap", name: $localize`Wrap between words` },
    { value: "break", name: $localize`Break anywhere` },
    { value: "trim", name: $localize`Trim with …` },
    { value: "cut", name: $localize`Cut off` },
    { value: "shrink", name: $localize`Make it smaller` },
  ];
  round = (size = 0) => String(Math.round(size * 10) / 10);
  asLong = (value: string) => (value || undefined) as Long | undefined;
  differs = () => Object.values(this.own()).some((x) => x !== undefined);
  /** Waits for the letters, because the text is measured with them. */
  async pick(font: string) {
    await loadFont(font, this.shown().bold);
    this.change.emit({ font: font || undefined });
  }
  async mark(key: Mark) {
    const on = !this.shown()[key];
    if (key === "bold") await loadFont(this.shown().font, on);
    this.change.emit({ [key]: on });
  }
  resize(field: HTMLInputElement) {
    if (!field.validity.valid) {
      field.value = this.round(this.shown().size);
      return;
    }
    this.change.emit({ size: field.value ? field.valueAsNumber : undefined });
  }
}
