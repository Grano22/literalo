import {
  Component,
  computed,
  effect,
  ElementRef,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { Pages } from "./pages";

const steps = [0.25, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3, 4];

/** Reads a PDF on the page. It is drawn here, and nothing in it can run. */
@Component({
  selector: "lit-pdf",
  template: `
    <div class="viewer">
      @if (count()) {
        <div
          class="viewer-bar pdf-tools"
          role="toolbar"
          aria-label="PDF"
          i18n-aria-label
        >
          <button
            type="button"
            [disabled]="page() === 1"
            (click)="go(page() - 1)"
            aria-label="Previous page"
            i18n-aria-label
          >
            ‹
          </button>
          <label
            ><span class="sr-only" i18n>Page</span>
            <input
              #number
              class="form-input"
              inputmode="numeric"
              [value]="page()"
              (change)="typed(number)"
            />
          </label>
          <span i18n>of {{ count() }}</span>
          <button
            type="button"
            [disabled]="page() === count()"
            (click)="go(page() + 1)"
            aria-label="Next page"
            i18n-aria-label
          >
            ›
          </button>
          <button
            type="button"
            (click)="zoom(-1)"
            [disabled]="scale() <= steps[0]"
            aria-label="Zoom out"
            i18n-aria-label
          >
            −
          </button>
          <output aria-label="Zoom" i18n-aria-label>{{ percent() }}</output>
          <button
            type="button"
            (click)="zoom(1)"
            [disabled]="scale() >= steps[steps.length - 1]"
            aria-label="Zoom in"
            i18n-aria-label
          >
            +
          </button>
          <button
            type="button"
            [attr.aria-pressed]="fit()"
            (click)="fitWidth()"
            i18n
          >
            Fit width
          </button>
        </div>
      }
      <div
        #place
        class="pdf-pages"
        tabindex="0"
        role="document"
        [attr.aria-label]="name()"
        [attr.aria-busy]="!count() && !problem()"
        [hidden]="!!problem()"
        (scroll)="scrolled()"
      ></div>
      <p role="alert">{{ problem() }}</p>
    </div>
  `,
})
export class Pdf {
  name = input.required<string>();
  address = input.required<string>();
  count = signal(0);
  page = signal(1);
  scale = signal(1);
  fit = signal(true);
  problem = signal("");
  percent = computed(() => Math.round(this.scale() * 100) + " %");
  steps = steps;
  private place = viewChild.required<ElementRef<HTMLElement>>("place");
  private pages?: Pages;
  constructor() {
    effect((onCleanup) => {
      const address = this.address();
      const place = this.place().nativeElement;
      let stopped = false;
      const width = new ResizeObserver(() => {
        if (this.fit() && this.pages) this.show(this.pages.fitting());
      });
      onCleanup(() => {
        stopped = true;
        width.disconnect();
        this.pages?.destroy();
        this.pages = undefined;
      });
      this.count.set(0);
      this.page.set(1);
      this.fit.set(true);
      this.problem.set("");
      void (async () => {
        try {
          const response = await fetch(address);
          if (!response.ok) throw Error(String(response.status));
          const pages = await Pages.open(
            place,
            await response.arrayBuffer(),
            (n) => $localize`Page ${n}`,
            () => stopped,
          );
          if (!pages) return;
          this.pages = pages;
          this.count.set(pages.count);
          this.show(pages.fitting());
          width.observe(place);
        } catch (error) {
          if (stopped) return;
          this.problem.set(
            (error as Error)?.name === "PasswordException"
              ? $localize`This PDF is locked with a password. Download it to open it.`
              : $localize`This PDF could not be shown. Download it to open it.`,
          );
        }
      })();
    });
  }
  private show(scale: number) {
    if (!this.pages || Math.abs(scale - this.shown) < 0.001) return;
    this.shown = scale;
    this.scale.set(scale);
    this.pages.show(scale);
  }
  private shown = 0;
  zoom(by: 1 | -1) {
    const now = this.scale();
    const next =
      by > 0
        ? steps.find((step) => step > now + 0.01)
        : steps.findLast((step) => step < now - 0.01);
    this.fit.set(false);
    if (next) this.show(next);
  }
  fitWidth() {
    this.fit.set(true);
    if (this.pages) this.show(this.pages.fitting());
  }
  go(page: number) {
    this.pages?.go(page);
    this.scrolled();
  }
  typed(field: HTMLInputElement) {
    const page = Math.round(Number(field.value));
    if (page >= 1 && page <= this.count()) this.go(page);
    field.value = String(this.page());
  }
  scrolled() {
    if (this.pages) this.page.set(this.pages.current());
  }
}
