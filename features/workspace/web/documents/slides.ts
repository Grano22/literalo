import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  model,
  OnDestroy,
  output,
  signal,
  viewChild,
} from "@angular/core";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { paintPage } from "./paint";

/** Shows a document page by page on the whole screen. */
@Component({
  selector: "lit-pdf-slides",
  template: `
    <div
      #sheet
      class="pdf-slides"
      role="document"
      tabindex="0"
      [attr.aria-label]="nameOf()"
      (click)="clicked($event)"
    ></div>
    <div
      class="pdf-slides-bar"
      role="group"
      aria-label="Presentation"
      i18n-aria-label
    >
      <button type="button" [disabled]="page() === 1" (click)="step(-1)" i18n>
        Back
      </button>
      <span role="status">{{ page() }} / {{ pdf().numPages }}</span>
      <button
        type="button"
        [disabled]="page() === pdf().numPages"
        (click)="step(1)"
        i18n
      >
        Next
      </button>
      <button type="button" (click)="closed.emit()" i18n>Close</button>
    </div>
  `,
  host: {
    class: "pdf-present",
    "(keydown)": "key($event)",
    "(document:fullscreenchange)": "changed()",
  },
})
export class Slides implements OnDestroy {
  private host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private sheet = viewChild.required<ElementRef<HTMLElement>>("sheet");
  pdf = input.required<PDFDocumentProxy>();
  turn = input(0);
  page = model.required<number>();
  closed = output();
  nameOf = computed(() => $localize`Page ${this.page()}`);
  private size = signal({ width: 0, height: 0 });
  private filled = false;
  private resized = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = this.host;
    this.size.set({ width, height });
  });
  constructor() {
    this.resized.observe(this.host);
    afterNextRender(() => {
      this.sheet().nativeElement.focus();
      // Without the right to do so, it fills the window.
      this.host.requestFullscreen?.().then(
        () => (this.filled = true),
        () => {},
      );
    });
    effect((onCleanup) => {
      const { width, height } = this.size();
      const [n, pdf, turn] = [this.page(), this.pdf(), this.turn()];
      if (!width) return;
      let active = true;
      let stop = () => {};
      onCleanup(() => {
        active = false;
        stop();
      });
      const ratio = Math.min(2, devicePixelRatio || 1);
      void (async () => {
        const page = await pdf.getPage(n);
        if (!active) return;
        const { canvas, done, cancel } = paintPage(
          page,
          (x) => Math.min(width / x.width, height / x.height) * ratio,
          turn,
        );
        stop = cancel;
        canvas.style.width = canvas.width / ratio + "px";
        await done;
        // The page before stays until this one is there.
        if (active) this.sheet().nativeElement.replaceChildren(canvas);
        // The next one is read already, so it comes at once.
        if (n < pdf.numPages)
          await (await pdf.getPage(n + 1)).getOperatorList();
      })().catch(() => {});
    });
  }
  step(by: number) {
    const next = this.page() + by;
    if (next >= 1 && next <= this.pdf().numPages) this.page.set(next);
  }
  clicked({ clientX }: MouseEvent) {
    this.step(clientX < innerWidth / 3 ? -1 : 1);
  }
  key(event: KeyboardEvent) {
    event.stopPropagation();
    const on = (event.target as Element).matches("button");
    const own = event.key === " " || event.key === "Enter";
    if (event.key === "Escape") this.closed.emit();
    else if (event.key === "Home") this.page.set(1);
    else if (event.key === "End") this.page.set(this.pdf().numPages);
    else if (/^(Arrow(Right|Down)|PageDown)$/.test(event.key) || (own && !on))
      this.step(event.shiftKey ? -1 : 1);
    else if (/^(Arrow(Left|Up)|PageUp|Backspace)$/.test(event.key))
      this.step(-1);
    else return;
    event.preventDefault();
  }
  /** Escape is taken by the browser while the screen is filled. */
  changed() {
    if (this.filled && !document.fullscreenElement) this.closed.emit();
  }
  ngOnDestroy() {
    this.resized.disconnect();
    if (document.fullscreenElement === this.host)
      void document.exitFullscreen();
  }
}
