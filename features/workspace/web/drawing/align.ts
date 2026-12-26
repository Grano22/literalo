import { Component, input, output } from "@angular/core";
import { Icon, type IconName } from "./parts";
import type { Align, Vertical } from "./text";

/** Where text is in its box, across and from top to bottom. */
@Component({
  selector: "lit-align",
  imports: [Icon],
  template: `
    <div
      class="choices"
      role="group"
      aria-label="Place of the text"
      i18n-aria-label
    >
      @for (x of aligns; track x.value) {
        <button
          type="button"
          class="icon-button"
          [title]="x.name"
          [attr.aria-label]="x.name"
          [attr.aria-pressed]="align() === x.value"
          (click)="change.emit({ align: x.value })"
        >
          <lit-icon [name]="x.icon" />
        </button>
      }
      @if (boxed()) {
        <span class="board-line"></span>
        @for (x of verticals; track x.value) {
          <button
            type="button"
            class="icon-button"
            [title]="x.name"
            [attr.aria-label]="x.name"
            [attr.aria-pressed]="(vertical() ?? 'middle') === x.value"
            (click)="change.emit({ vertical: x.value })"
          >
            <lit-icon [name]="x.icon" />
          </button>
        }
      }
    </div>
  `,
})
export class AlignFields {
  align = input<Align>();
  vertical = input<Vertical>();
  /** The box is larger than its text, so there is a top and a bottom. */
  boxed = input(false);
  change = output<{ align?: Align; vertical?: Vertical }>();
  aligns: { value: Align; name: string; icon: IconName }[] = [
    { value: "left", name: $localize`Text to the left`, icon: "textLeft" },
    {
      value: "center",
      name: $localize`Text in the middle`,
      icon: "textMiddle",
    },
    { value: "right", name: $localize`Text to the right`, icon: "textRight" },
  ];
  verticals: { value: Vertical; name: string; icon: IconName }[] = [
    { value: "top", name: $localize`Text at the top`, icon: "textTop" },
    {
      value: "middle",
      name: $localize`Text halfway down`,
      icon: "textCenter",
    },
    {
      value: "bottom",
      name: $localize`Text at the bottom`,
      icon: "textBottom",
    },
  ];
}
