import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
} from "@angular/core";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { paintPage } from "./paint";

const wide = 116;
/** Small pictures of all pages. Only those that can be seen are drawn. */
@Component({
  selector: "lit-pdf-thumbs",
  template: `
    <ol class="pdf-thumbs">
      @for (n of pages(); track n) {
        <li>
          <button
            type="button"
            [attr.data-page]="n"
            [attr.aria-current]="n === page() ? 'page' : null"
            [attr.aria-label]="nameOf(n)"
            (click)="pick.emit(n)"
          >
            <span class="pdf-thumb"></span>
            <span aria-hidden="true">{{ labels()?.[n - 1] ?? n }}</span>
          </button>
        </li>
      }
    </ol>
  `,
})
export class Thumbs {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  pdf = input.required<PDFDocumentProxy>();
  page = input.required<number>();
  turn = input(0);
  labels = input<string[] | null>(null);
  pick = output<number>();
  pages = computed(() =>
    Array.from({ length: this.pdf().numPages }, (_, i) => i + 1),
  );
  nameOf = (n: number) => $localize`Page ${n}`;
  constructor() {
    effect((onCleanup) => {
      const pdf = this.pdf();
      const turn = this.turn();
      const running = new Map<Element, () => void>();
      const seen = new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries) {
            running.get(target)?.();
            running.delete(target);
            const place = target.querySelector(".pdf-thumb")!;
            if (!isIntersecting) place.replaceChildren();
            else running.set(target, draw(target, place));
          }
        },
        { root: this.host.nativeElement.parentElement, rootMargin: "50% 0px" },
      );
      const draw = (button: Element, place: Element) => {
        let stop = () => {};
        let active = true;
        void (async () => {
          const n = Number(button.getAttribute("data-page"));
          const page = await pdf.getPage(n);
          if (!active) return;
          const { canvas, done, cancel } = paintPage(
            page,
            ({ width, height }) =>
              (wide * Math.min(2, devicePixelRatio)) / Math.max(width, height),
            turn,
          );
          stop = cancel;
          await done;
          if (active) place.replaceChildren(canvas);
        })().catch(() => {});
        return () => {
          active = false;
          stop();
        };
      };
      const frame = requestAnimationFrame(() =>
        this.host.nativeElement
          .querySelectorAll("button")
          .forEach((x) => seen.observe(x)),
      );
      onCleanup(() => {
        cancelAnimationFrame(frame);
        seen.disconnect();
        running.forEach((stop) => stop());
      });
    });
    effect(() => {
      const n = this.page();
      const button = this.host.nativeElement.querySelector(
        `[data-page="${n}"]`,
      );
      button?.scrollIntoView({ block: "nearest" });
    });
  }
}
