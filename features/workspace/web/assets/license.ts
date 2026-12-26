import { Component, computed, input, output, signal } from "@angular/core";
import { licenses } from "../../../../packages/shared";
import { label } from "../labels";

const other = "\0";
/** Chooses a common license or takes the name of another one. */
@Component({
  selector: "lit-license",
  template: `
    <label
      >{{ label("License") }}
      <select
        class="form-select"
        [attr.aria-label]="label('License')"
        (change)="choose($any($event.target).value, text)"
      >
        <option value="" [selected]="!value() && !typing()" i18n>
          Not known yet
        </option>
        @for (license of licenses; track license) {
          <option
            [value]="license"
            [selected]="!typing() && license === value()"
          >
            {{ label(license) }}
          </option>
        }
        <option [value]="other" [selected]="typing()" i18n>
          Another license…
        </option>
      </select>
    </label>
    <label [hidden]="!typing()"
      ><ng-container i18n>Name of the license</ng-container>
      <input
        #text
        class="form-input"
        maxlength="200"
        [value]="typing() ? (value() ?? '') : ''"
        (change)="changed.emit(text.value.trim())"
      />
    </label>
  `,
})
export class License {
  label = label;
  licenses = licenses;
  other = other;
  value = input<string>();
  changed = output<string>();
  private opened = signal(false);
  typing = computed(
    () =>
      this.opened() ||
      (!!this.value() && !licenses.some((x) => x === this.value())),
  );
  choose(value: string, text: HTMLInputElement) {
    this.opened.set(value === other);
    if (value !== other) this.changed.emit(value);
    else setTimeout(() => text.focus());
  }
}
