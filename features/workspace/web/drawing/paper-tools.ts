import {
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  LOCALE_ID,
  output,
  signal,
} from "@angular/core";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Contents, type Entry } from "../documents/contents";
import { pagesIn } from "../documents/find";
import { targetOf } from "../documents/target";
import type { Papers } from "./papers";
import { Icon } from "./parts";
import type { Of } from "./pieces";

export type PaperMenu = "contents" | "extract";
/** More objects at once would only be in the way. */
const mostLaid = 300;

/** Everything that can be done with a document on the board. */
@Component({
  selector: "lit-paper-tools",
  imports: [Contents, Icon],
  template: `
    <strong class="paper-name" [title]="name()">{{ name() }}</strong>
    @if (piece().locked || sealed()) {
      <span class="paper-count" i18n
        >Page {{ piece().page }} of {{ piece().pages }}</span
      >
    } @else {
      <button
        type="button"
        class="icon-button"
        title="Page before"
        i18n-title
        aria-label="Page before"
        i18n-aria-label
        [disabled]="!address() || page() <= 1"
        (click)="turn(page() - 1)"
      >
        ‹
      </button>
      <input
        #field
        class="form-input"
        inputmode="numeric"
        autocomplete="off"
        maxlength="6"
        aria-label="Page of the document"
        i18n-aria-label
        [disabled]="!address()"
        [value]="page()"
        (change)="typed(field)"
        (keydown.enter)="typed(field)"
      />
      <span class="paper-count" i18n>of {{ piece().pages }}</span>
      <button
        type="button"
        class="icon-button"
        title="Page after"
        i18n-title
        aria-label="Page after"
        i18n-aria-label
        [disabled]="!address() || page() >= piece().pages"
        (click)="turn(page() + 1)"
      >
        ›
      </button>
    }
    @if (address(); as address) {
      @if (sealed()) {
        <button type="button" (click)="unlock.emit()">
          <lit-icon name="lock" />
          <ng-container i18n>Enter password</ng-container>
        </button>
      } @else if (!piece().locked) {
        <div class="board-menu">
          <button
            type="button"
            class="icon-button"
            title="Table of contents"
            i18n-title
            aria-label="Table of contents"
            i18n-aria-label
            [attr.aria-expanded]="open() === 'contents'"
            (click)="list()"
          >
            <lit-icon name="bookmark" />
          </button>
          @if (open() === "contents") {
            <div class="board-pop wide paper-contents">
              @if (entries(); as all) {
                @if (all.length) {
                  <lit-pdf-contents [entries]="all" (pick)="follow($event)" />
                } @else {
                  <p class="hint" i18n>
                    This document has no table of contents.
                  </p>
                }
              } @else {
                <p class="hint" role="status" i18n>Loading…</p>
              }
            </div>
          }
        </div>
        <div class="board-menu">
          <button
            type="button"
            class="icon-button"
            title="Extract pages"
            i18n-title
            aria-label="Extract pages"
            i18n-aria-label
            [attr.aria-expanded]="open() === 'extract'"
            (click)="problem.set(''); toggle.emit('extract')"
          >
            <lit-icon name="extract" />
          </button>
          @if (open() === "extract") {
            <form
              class="board-pop wide web-pop"
              (submit)="lay($event, range.value)"
            >
              <label for="paper-range" i18n>Pages to lay on the board</label>
              <input
                #range
                id="paper-range"
                class="form-input"
                autocomplete="off"
                maxlength="500"
                aria-describedby="paper-hint paper-problem"
                [placeholder]="'1-' + piece().pages"
              />
              <p id="paper-hint" class="hint" i18n>
                Such as 2-5, 9. Leave this empty for all pages.
              </p>
              <p id="paper-problem" class="board-problem" role="alert">
                {{ problem() }}
              </p>
              <button class="primary" i18n>Extract pages</button>
            </form>
          }
        </div>
      }
      @if (!sealed()) {
        <button
          type="button"
          class="icon-button"
          title="Read"
          i18n-title
          aria-label="Read"
          i18n-aria-label
          (click)="read.emit()"
        >
          <lit-icon name="read" />
        </button>
        <button
          type="button"
          class="icon-button"
          title="Present the document"
          i18n-title
          aria-label="Present the document"
          i18n-aria-label
          (click)="present.emit()"
        >
          <lit-icon name="present" />
        </button>
      }
      <a
        class="icon-button"
        title="Download"
        i18n-title
        aria-label="Download"
        i18n-aria-label
        [href]="address"
        [download]="file()"
      >
        <lit-icon name="download" />
      </a>
    } @else {
      <span class="hint" i18n>The file is gone.</span>
    }
    <span class="board-line"></span>
  `,
})
export class PaperTools {
  private locale = inject(LOCALE_ID);
  piece = input.required<Of<"pdf">>();
  name = input.required<string>();
  /** Where the file is, if it is still there. */
  address = input<string>();
  file = input("");
  papers = input.required<Papers>();
  /** Its password is missing. */
  sealed = input(false);
  unlock = output();
  open = input<string | null>(null);
  toggle = output<PaperMenu>();
  turned = output<number>();
  laid = output<number[]>();
  read = output();
  present = output();
  private place = computed(() => this.piece().id + ":" + this.piece().page);
  /** What was asked for, so fast clicks count while a page is on its way. */
  page = linkedSignal({
    source: this.place,
    computation: () => this.piece().page,
  });
  problem = signal("");
  private asset = computed(() => this.piece().asset);
  entries = linkedSignal<string, Entry[] | undefined>({
    source: this.asset,
    computation: () => undefined,
  });
  turn(page: number) {
    this.page.set(page);
    this.turned.emit(page);
  }
  typed(field: HTMLInputElement) {
    const page = Math.round(Number(field.value));
    const fits = page >= 1 && page <= this.piece().pages;
    if (!fits) field.value = String(this.page());
    else if (page !== this.page()) this.turn(page);
  }
  private with<T>(run: (pdf: PDFDocumentProxy) => Promise<T>) {
    return this.papers().read(this.asset(), run);
  }
  async list() {
    this.toggle.emit("contents");
    if (this.entries()) return;
    const asset = this.asset();
    const found = await this.with((pdf) => pdf.getOutline()).catch(() => null);
    if (asset === this.asset()) this.entries.set(found ?? []);
  }
  async follow({ dest }: Entry) {
    const target = await this.with((pdf) => targetOf(pdf, dest)).catch(
      () => undefined,
    );
    if (target) this.turn(target.page);
  }
  lay(event: Event, text: string) {
    event.preventDefault();
    const { pages } = this.piece();
    const all = text.trim()
      ? pagesIn(text, pages)
      : Array.from({ length: pages }, (_, i) => i + 1);
    const most = mostLaid.toLocaleString(this.locale);
    if (!all?.length)
      this.problem.set($localize`Enter pages from 1 to ${pages}:count:.`);
    else if (all.length > mostLaid)
      this.problem.set($localize`Choose up to ${most}:count: pages at once.`);
    else {
      this.problem.set("");
      this.laid.emit(all);
    }
  }
}
