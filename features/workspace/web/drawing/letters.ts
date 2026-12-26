import { Component, input, output } from "@angular/core";
import type { Letters, Look } from "./editor";
import { familyOf, fonts, loadFont } from "./fonts";
import { Icon, Swatches, type IconName, type Swatch } from "./parts";
import type { Align } from "./text";

/** Font, size, weight, alignment and color of text. */
@Component({
  selector: "lit-letters",
  imports: [Icon, Swatches],
  template: `
    <div class="font-list" role="group" aria-label="Font" i18n-aria-label>
      <button
        type="button"
        [attr.aria-pressed]="!value().font"
        (click)="change.emit({ font: undefined })"
        i18n
      >
        Standard
      </button>
      @for (x of fonts; track x.id) {
        <button
          type="button"
          [style.font-family]="familyOf(x.id)"
          [attr.aria-pressed]="value().font === x.id"
          (click)="pick(x.id)"
        >
          {{ x.id }}
        </button>
      }
    </div>
    <div class="choices" role="group" aria-label="Text size" i18n-aria-label>
      @if (auto()) {
        <button
          type="button"
          [attr.aria-pressed]="!value().size"
          (click)="change.emit({ size: undefined })"
          i18n
        >
          Automatic
        </button>
      }
      @for (x of sizes; track x.value) {
        <button
          type="button"
          [attr.aria-pressed]="value().size === x.value"
          (click)="change.emit({ size: x.value })"
        >
          {{ x.name }}
        </button>
      }
    </div>
    <div class="choices" role="group" aria-label="Text style" i18n-aria-label>
      <button
        type="button"
        class="icon-button"
        title="Bold"
        i18n-title
        aria-label="Bold"
        i18n-aria-label
        [attr.aria-pressed]="!!value().bold"
        (click)="thicken()"
      >
        <lit-icon name="bold" />
      </button>
      <button
        type="button"
        class="icon-button"
        title="Italic"
        i18n-title
        aria-label="Italic"
        i18n-aria-label
        [attr.aria-pressed]="!!value().italic"
        (click)="change.emit({ italic: value().italic ? undefined : true })"
      >
        <lit-icon name="italic" />
      </button>
      <span class="board-line"></span>
      @for (x of aligns; track x.value) {
        <button
          type="button"
          class="icon-button"
          [title]="x.name"
          [attr.aria-label]="x.name"
          [attr.aria-pressed]="(value().align ?? usual()) === x.value"
          (click)="change.emit({ align: x.value })"
        >
          <lit-icon [name]="x.icon" />
        </button>
      }
    </div>
    @if (colors(); as colors) {
      <lit-swatches
        name="Text color"
        i18n-name
        empty="Automatic"
        i18n-empty
        [colors]="colors"
        [value]="value().letterColor"
        (pick)="change.emit({ letterColor: $event || undefined })"
      />
    }
  `,
})
export class LetterFields {
  value = input.required<Letters>();
  /** Notes find the size of their text by themselves. */
  auto = input(false);
  usual = input<Align>("center");
  /** Offered where text has a color of its own. */
  colors = input<Swatch[]>();
  change = output<Look>();
  fonts = fonts;
  familyOf = familyOf;
  sizes = [
    { value: 14, name: $localize`Small` },
    { value: 20, name: $localize`Medium` },
    { value: 32, name: $localize`Large` },
    { value: 56, name: $localize`Huge` },
  ];
  aligns: { value: Align; name: string; icon: IconName }[] = [
    { value: "left", name: $localize`Text to the left`, icon: "textLeft" },
    {
      value: "center",
      name: $localize`Text in the middle`,
      icon: "textMiddle",
    },
    { value: "right", name: $localize`Text to the right`, icon: "textRight" },
  ];
  constructor() {
    // Each name is shown in its own letters.
    for (const { id } of fonts) void loadFont(id);
  }
  /** Waits for the letters, because the text is measured with them. */
  async pick(font: string) {
    await loadFont(font, this.value().bold);
    this.change.emit({ font });
  }
  async thicken() {
    const bold = this.value().bold ? undefined : true;
    await loadFont(this.value().font, bold);
    this.change.emit({ bold });
  }
}
