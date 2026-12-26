import { Component, input, output } from "@angular/core";
import { label } from "../labels";
import type { Figure } from "./figures";

const icons = {
  select: "M5 3l14 8-6 2-2 6z",
  hand: "M8 12V6a1.6 1.6 0 0 1 3.2 0v5V4.5a1.6 1.6 0 0 1 3.2 0V11V6a1.6 1.6 0 0 1 3.2 0v8c0 4-2.5 7-6.3 7-3 0-4.5-1.5-6-4l-2-3.6a1.5 1.5 0 0 1 2.5-1.6z",
  pen: "M4 20l5-1L21 7l-4-4L5 15z M14 6l4 4",
  shape: "M3 3h10v10H3z M21 16a5 5 0 1 1-10 0 5 5 0 0 1 10 0z",
  note: "M4 4h16v11l-5 5H4z M20 15h-5v5",
  card: "M4 5h16v14H4z M8 9h8 M8 12h5 M8 15.5h.01 M12 15.5h4",
  web: "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.500 1.500 M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.500",
  detach:
    "M10 14a4 4 0 0 0 3 1.500 M16 14.400l3-3a4 4 0 0 0-5.700-5.700l-1.500 1.500 M8 9.600l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.500 M4 4l16 16",
  open: "M10 5H5v14h14v-5 M14 4h6v6 M20 4l-9 9",
  border: "M4 4h16v16H4z M8 8h8v8H8z",
  image: "M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M15.5 9.5h.01",
  ui: "M4 5h16v14H4z M4 9h16 M7 13h5v3H7z M15 13h2 M15 16h2",
  icon: "M12 3l2.6 5.6 6 .7-4.4 4.1 1.2 6L12 16.4 6.6 19.4l1.2-6L3.4 9.3l6-.7z",
  text: "M5 6V4h14v2 M12 4v16 M9 20h6",
  link: "M5 19 19 5 M11 5h8v8",
  frame: "M7 3v18 M17 3v18 M3 7h18 M3 17h18",
  eraser: "M8 20 3 15 14 4l7 7-9 9z M8 9l8 8 M8 20h13",
  bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7z M7 12h7a3.5 3.5 0 0 1 0 7H7z",
  italic: "M11 5h7 M6 19h7 M14.5 5l-5 14",
  textLeft: "M4 6h16 M4 11h10 M4 16h14",
  textMiddle: "M4 6h16 M7 11h10 M5 16h14",
  textRight: "M4 6h16 M10 11h10 M6 16h14",
  next: "M4 4h11v7 M4 4v11h7 M11 11h9v9h-9z",
  undo: "M9 5 4 10l5 5 M4 10h10a6 6 0 0 1 0 12h-3",
  redo: "M15 5l5 5-5 5 M20 10H10a6 6 0 0 0 0 12h3",
  grid: "M4 4h16v16H4z M4 12h16 M12 4v16",
  front: "M9 9h11v11H9z M15 5V4H4v11h1",
  back: "M4 4h11v11H4z M19 9h1v11H9v-1",
  copy: "M8 8h12v12H8z M16 8V4H4v12h4",
  lock: "M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4",
  unlock: "M5 11h14v10H5z M8 11V7a4 4 0 0 1 7.5-2",
  delete: "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5 M14 11v5",
  group: "M4 4h9v9H4z M11 11h9v9h-9z",
  align: "M4 3v18 M8 6h12v4H8z M8 14h7v4H8z",
  wand: "M4 20 15 9 M14 4v3 M20 10h-3 M19 5l-2 2 M12.5 11.5l-2-2",
  line: "M4 7h16 M4 12h16 M4 18h16",
  straight: "M4 20 20 4",
  curved: "M4 20C4 8 20 16 20 4",
  elbow: "M4 20h8V4h8",
  start: "M20 12H5 M10 6l-6 6 6 6",
  end: "M4 12h15 M14 6l6 6-6 6",
  left: "M4 3v18 M8 6h12v4H8z M8 14h7v4H8z",
  center: "M12 3v18 M5 6h14v4H5z M8 14h8v4H8z",
  right: "M20 3v18 M4 6h12v4H4z M9 14h7v4H9z",
  top: "M3 4h18 M6 8h4v12H6z M14 8h4v7h-4z",
  middle: "M3 12h18 M6 5h4v14H6z M14 8h4v8h-4z",
  bottom: "M3 20h18 M6 4h4v12H6z M14 9h4v7h-4z",
  across: "M3 4v16 M21 4v16 M9 8h6v8H9z",
  down: "M4 3h16 M4 21h16 M8 9h8v6H8z",
  size: "M4 18 9 6l5 12 M6 14h6 M15 18l3-7 3 7 M16 16h4",
  fit: "M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5",
  help: "M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2 M12 18v.01",
  settings: "M4 7h10 M18 7h2 M16 5v4 M4 17h2 M10 17h10 M8 15v4",
};
export type IconName = keyof typeof icons;
@Component({
  selector: "lit-icon",
  template: `
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path [attr.d]="icons[name()]" />
    </svg>
  `,
})
export class Icon {
  icons = icons;
  name = input.required<IconName>();
}

export type Swatch = { value: string; name: string };
@Component({
  selector: "lit-swatches",
  template: `
    <div class="swatches" role="group" [attr.aria-label]="name()">
      @if (empty(); as none) {
        <button
          type="button"
          [title]="none"
          [attr.aria-label]="none"
          [attr.aria-pressed]="!value()"
          (click)="pick.emit('')"
        >
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10.5" fill="white" stroke="#93a8a1" />
            <path d="M5 19 19 5" stroke="#b3263f" stroke-width="1.6" />
          </svg>
        </button>
      }
      @for (x of colors(); track x.value) {
        <button
          type="button"
          [title]="x.name"
          [attr.aria-label]="x.name"
          [attr.aria-pressed]="value() === x.value"
          (click)="pick.emit(x.value)"
        >
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
            <circle
              cx="12"
              cy="12"
              r="10.5"
              [attr.fill]="x.value"
              stroke="#17302a33"
            />
          </svg>
        </button>
      }
    </div>
  `,
})
export class Swatches {
  name = input.required<string>();
  colors = input.required<Swatch[]>();
  value = input<string>();
  /** Offers no color under this name. */
  empty = input<string>();
  pick = output<string>();
}

/** Figures as small pictures, to choose one or to enable several. */
@Component({
  selector: "lit-figures",
  template: `
    <div class="figure-list">
      @for (figure of figures(); track figure.id) {
        <button
          type="button"
          [title]="label(figure.name)"
          [attr.aria-label]="label(figure.name)"
          [attr.aria-pressed]="on()(figure)"
          (click)="pick.emit(figure)"
        >
          <svg
            aria-hidden="true"
            width="24"
            height="24"
            viewBox="-14 -14 128 128"
            fill="none"
            stroke="currentColor"
            stroke-width="9"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path [attr.d]="figure.build?.(100, 70) ?? figure.d" />
          </svg>
        </button>
      }
    </div>
  `,
})
export class Figures {
  label = label;
  figures = input.required<readonly Figure[]>();
  on = input<(figure: Figure) => boolean>(() => false);
  pick = output<Figure>();
}
