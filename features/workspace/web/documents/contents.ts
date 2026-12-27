import { NgTemplateOutlet } from "@angular/common";
import { Component, input, linkedSignal, output } from "@angular/core";
import type { PDFDocumentProxy } from "pdfjs-dist";

export type Entry = Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>[number];

/** The table of contents that a PDF brings along. */
@Component({
  selector: "lit-pdf-contents",
  imports: [NgTemplateOutlet],
  template: `
    <ng-template #list let-entries let-level="level">
      <ul>
        @for (x of entries; track $index) {
          <li>
            @if (x.items.length) {
              <button
                type="button"
                class="pdf-fold"
                [attr.aria-expanded]="open().has(x)"
                [attr.aria-label]="x.title"
                (click)="toggle(x)"
              >
                {{ open().has(x) ? "▾" : "▸" }}
              </button>
            }
            @if (web(x); as address) {
              <a target="_blank" rel="noopener noreferrer" [href]="address">{{
                x.title
              }}</a>
            } @else {
              <button
                type="button"
                class="pdf-entry"
                [class.strong]="x.bold"
                (click)="pick.emit(x)"
              >
                {{ x.title }}
              </button>
            }
            @if (x.items.length && open().has(x) && level < 20) {
              <ng-container
                [ngTemplateOutlet]="list"
                [ngTemplateOutletContext]="{
                  $implicit: x.items,
                  level: level + 1,
                }"
              />
            }
          </li>
        }
      </ul>
    </ng-template>
    <nav
      class="pdf-contents"
      aria-label="Table of contents"
      i18n-aria-label
    >
      <ng-container
        [ngTemplateOutlet]="list"
        [ngTemplateOutletContext]="{ $implicit: entries(), level: 0 }"
      />
    </nav>
  `,
})
export class Contents {
  entries = input.required<Entry[]>();
  pick = output<Entry>();
  /** The file says which entries are open. Few are always. */
  open = linkedSignal<ReadonlySet<Entry>>(() => {
    const all = this.entries();
    return new Set(
      all.filter(
        (x) => all.length < 4 || (x.count !== undefined && x.count > 0),
      ),
    );
  });
  toggle(entry: Entry) {
    this.open.update((all) => {
      const next = new Set(all);
      if (!next.delete(entry)) next.add(entry);
      return next;
    });
  }
  web = ({ url }: Entry) =>
    url && /^(https?:|mailto:)/i.test(url) ? url : undefined;
}
