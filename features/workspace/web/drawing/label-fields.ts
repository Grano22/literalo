import { Component, computed, input, output, signal } from "@angular/core";
import {
  cardColors,
  type CardColor,
  type Label,
} from "../../../../packages/shared/board";
import { spoken } from "../labels";

/** Labels with colors, for cards and for everything else on a board. */
@Component({
  selector: "lit-label-fields",
  template: `
    <label [for]="key()" i18n>Labels</label>
    <div class="tag-cloud">
      @for (x of labels(); track x.text) {
        <span [class]="'tag-chip card-' + x.color"
          >{{ x.text }}
          <button
            type="button"
            [attr.aria-label]="spoken.removeLabel(x.text)"
            (click)="drop.emit(x)"
          >
            ×
          </button>
        </span>
      }
      <input
        #entry
        [id]="key()"
        type="text"
        autocomplete="off"
        maxlength="60"
        placeholder="Add a label…"
        i18n-placeholder
        (keydown.enter)="$event.preventDefault(); write(entry)"
        (blur)="write(entry)"
      />
    </div>
    <!-- Pressing a color keeps the label that is being typed. -->
    <div
      class="card-colors"
      role="group"
      aria-label="Color of the next label"
      i18n-aria-label
      (pointerdown)="$event.preventDefault()"
    >
      @for (x of colors; track x.id) {
        <button
          type="button"
          [class]="'card-' + x.id"
          [title]="x.name"
          [attr.aria-label]="x.name"
          [attr.aria-pressed]="color() === x.id"
          (click)="color.set(x.id)"
        ></button>
      }
    </div>
    @if (more().length) {
      <div
        class="tag-cloud offered"
        role="group"
        aria-label="Labels on this board"
        i18n-aria-label
      >
        @for (x of more(); track x.text) {
          <button
            type="button"
            [class]="'tag-chip card-' + x.color"
            (click)="add.emit(x)"
          >
            + {{ x.text }}
          </button>
        }
      </div>
    }
  `,
})
export class LabelFields {
  key = input.required<string>();
  labels = input.required<Label[]>();
  /** Labels that are used already. */
  offered = input<Label[]>([]);
  add = output<Label>();
  drop = output<Label>();
  spoken = spoken;
  color = signal<CardColor>("blue");
  private names: Record<CardColor, string> = {
    gray: $localize`Gray`,
    red: $localize`Red`,
    orange: $localize`Orange`,
    yellow: $localize`Yellow`,
    green: $localize`Green`,
    blue: $localize`Blue`,
    purple: $localize`Purple`,
  };
  colors = cardColors.map((id) => ({ id, name: this.names[id] }));
  more = computed(() =>
    this.offered()
      .filter((x) => !this.labels().some(({ text }) => text === x.text))
      .slice(0, 12),
  );
  write(field: HTMLInputElement) {
    const text = field.value.trim().slice(0, 60);
    field.value = "";
    if (!text) return;
    // A label that is known keeps its color.
    const known = this.offered().find((x) => x.text === text);
    this.add.emit(known ?? { text, color: this.color() });
  }
}
