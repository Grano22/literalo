import { Component, computed, input, model, output } from "@angular/core";

export type Showing = "frames" | "objects" | "selection" | "frame" | "map";
export type Slide = { id: number; name: string; skip: boolean };

/** What is presented, and in which order. */
@Component({
  selector: "lit-present-panel",
  template: `
    <fieldset class="present-modes">
      <legend i18n>What to show</legend>
      @for (x of modes(); track x.mode) {
        <label class="switch-line">
          <input
            type="radio"
            name="present-mode"
            [checked]="mode() === x.mode"
            (change)="mode.set(x.mode)"
          />
          {{ x.name }}
        </label>
      }
    </fieldset>
    @if (mode() === "frames") {
      <label class="switch-line">
        <input
          type="checkbox"
          class="form-checkbox"
          [checked]="build()"
          (change)="build.set(!build())"
        />
        <ng-container i18n>Show what is in a frame one by one</ng-container>
      </label>
      <ol
        class="present-slides"
        aria-label="Order of the frames"
        i18n-aria-label
      >
        @for (x of slides(); track x.id) {
          <li>
            <label class="switch-line">
              <input
                type="checkbox"
                class="form-checkbox"
                [checked]="!x.skip"
                (change)="skip.emit({ id: x.id, skip: !x.skip })"
              />
              <span [title]="x.name">{{ x.name }}</span>
            </label>
            <button
              type="button"
              class="icon-button"
              [title]="earlier(x.name)"
              [attr.aria-label]="earlier(x.name)"
              [disabled]="$first"
              (click)="move($index, -1)"
            >
              ↑
            </button>
            <button
              type="button"
              class="icon-button"
              [title]="later(x.name)"
              [attr.aria-label]="later(x.name)"
              [disabled]="$last"
              (click)="move($index, 1)"
            >
              ↓
            </button>
          </li>
        }
      </ol>
    } @else if (!slides().length) {
      <p class="hint" i18n>
        Draw frames around parts of the board to show them like slides.
      </p>
    }
    <button
      type="button"
      class="primary"
      [disabled]="empty()"
      (click)="start.emit()"
      i18n
    >
      Start presentation
    </button>
  `,
})
export class PresentPanel {
  slides = input.required<Slide[]>();
  /** How many objects are selected. */
  selected = input(0);
  /** The name of the frame that is selected. */
  frame = input<string>();
  mode = model.required<Showing>();
  build = model(false);
  start = output();
  order = output<number[]>();
  skip = output<{ id: number; skip: boolean }>();
  modes = computed(() => {
    const frame = this.frame();
    const all: { mode: Showing; name: string }[] = [
      { mode: "objects", name: $localize`All objects, one after another` },
    ];
    if (this.slides().length)
      all.unshift({ mode: "frames", name: $localize`Frames, like slides` });
    if (frame !== undefined)
      all.push({
        mode: "frame",
        name: $localize`Only what is in “${frame}:frame:”`,
      });
    else if (this.selected())
      all.push({
        mode: "selection",
        name: $localize`Only the selection (${this.selected()}:count:)`,
      });
    return all;
  });
  empty = computed(
    () => this.mode() === "frames" && this.slides().every((x) => x.skip),
  );
  earlier = (name: string) => $localize`Show “${name}:frame:” earlier`;
  later = (name: string) => $localize`Show “${name}:frame:” later`;
  move(at: number, by: 1 | -1) {
    const ids = this.slides().map(({ id }) => id);
    [ids[at], ids[at + by]] = [ids[at + by], ids[at]];
    this.order.emit(ids);
  }
}
