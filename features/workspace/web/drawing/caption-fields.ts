import { Component, input, output } from "@angular/core";
import type { Caption } from "./caption";
import { Swatches, type Swatch } from "./parts";

/** Whether a picture shows its caption, where, and on which color. */
@Component({
  selector: "lit-caption-fields",
  imports: [Swatches],
  template: `
    <label class="switch-line">
      <input
        #on
        type="checkbox"
        class="form-checkbox"
        [checked]="shown()"
        (change)="toggle.emit(on.checked)"
      />
      <ng-container i18n>Show the caption</ng-container>
    </label>
    @if (shown()) {
      <div
        class="choices"
        role="group"
        aria-label="Place of the caption"
        i18n-aria-label
      >
        <button
          type="button"
          [attr.aria-pressed]="!!value().above"
          (click)="change.emit({ above: true })"
          i18n
        >
          Top
        </button>
        <button
          type="button"
          [attr.aria-pressed]="!value().above"
          (click)="change.emit({ above: undefined })"
          i18n
        >
          Bottom
        </button>
      </div>
      <details class="ribbon-colors" [open]="open()">
        <summary i18n>Ribbon</summary>
        <lit-swatches
          name="Color of the ribbon"
          i18n-name
          empty="No ribbon"
          i18n-empty
          [colors]="colors()"
          [value]="value().ribbon"
          (pick)="change.emit({ ribbon: $event || undefined })"
        />
      </details>
    }
  `,
})
export class CaptionFields {
  shown = input.required<boolean>();
  value = input.required<Caption>();
  colors = input.required<Swatch[]>();
  open = input(true);
  toggle = output<boolean>();
  change = output<Caption>();
}
