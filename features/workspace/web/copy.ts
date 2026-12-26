import { Component, ElementRef, inject, input, signal } from "@angular/core";
import { spoken } from "./labels";

/** Copies a value, or selects the element beside it when that is refused. */
@Component({
  selector: "lit-copy",
  template: `
    <button
      type="button"
      class="copy"
      [class.copied]="state() === 'copied'"
      [attr.aria-label]="spoken.copy(name())"
      [title]="spoken.copy(name())"
      (click)="copy()"
    >
      <svg
        aria-hidden="true"
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        @if (state() === "copied") {
          <path d="M4 12l5 5L20 6" />
        } @else {
          <path
            d="M9 9h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2z M5 15a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2"
          />
        }
      </svg>
    </button>
    <span role="status" [class.sr-only]="state() !== 'selected'">
      @if (state() === "copied") {
        <ng-container i18n>Copied</ng-container>
      } @else if (state() === "selected") {
        <ng-container i18n>Selected. Copy it with the keyboard.</ng-container>
      }
    </span>
  `,
})
export class Copy {
  spoken = spoken;
  name = input.required<string>();
  value = input.required<string>();
  state = signal<"" | "copied" | "selected">("");
  private host: HTMLElement = inject(ElementRef).nativeElement;
  private timer = 0;
  async copy() {
    clearTimeout(this.timer);
    try {
      await navigator.clipboard.writeText(this.value());
      this.state.set("copied");
    } catch {
      const text = this.host.parentElement?.querySelector(
        ".copy-text, code, textarea",
      );
      if (text instanceof HTMLTextAreaElement) text.select();
      else if (text) getSelection()?.selectAllChildren(text);
      this.state.set("selected");
    }
    this.timer = window.setTimeout(() => this.state.set(""), 2500);
  }
}
