import { Component, computed, input, output, signal } from "@angular/core";
import type { Item } from "../../../../packages/shared";
import { fileAddress } from "../assets/preview";
import { Icon } from "./parts";

/** The type of what is dragged from this panel onto the board. */
export const imageType = "application/x-literalo-image";
const page = 40;

/** Pictures of the product, and ways to add more. */
@Component({
  selector: "lit-image-panel",
  imports: [Icon],
  template: `
    @if (images().length > 8) {
      <input
        #field
        type="search"
        class="form-input"
        aria-label="Search"
        i18n-aria-label
        placeholder="Search…"
        i18n-placeholder
        [value]="query()"
        (input)="query.set(field.value); most.set(page)"
      />
    }
    @if (shown().length) {
      <ul class="image-list">
        @for (x of shown(); track x.id) {
          <li>
            <button
              type="button"
              draggable="true"
              [title]="x.title"
              [attr.aria-label]="x.title"
              (click)="pick.emit(x.id)"
              (dragstart)="drag($event, x.id)"
            >
              @if (x.file?.type === "application/pdf") {
                <lit-icon name="document" />
                <span>{{ x.title }}</span>
              } @else {
                <img
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable="false"
                  [src]="address(x)"
                />
              }
            </button>
          </li>
        }
      </ul>
      @if (found().length > most()) {
        <button
          type="button"
          class="soft"
          (click)="most.set(most() + page)"
          i18n
        >
          Show more
        </button>
      }
    } @else {
      <p class="hint" i18n>No pictures yet.</p>
    }
    <input
      hidden
      #picker
      type="file"
      multiple
      accept="image/*,application/pdf,.zip"
      aria-label="Files"
      i18n-aria-label
      (change)="choose(picker)"
    />
    <button
      type="button"
      class="soft"
      [disabled]="busy()"
      (click)="picker.click()"
      i18n
    >
      Choose files
    </button>
    <form class="image-address" (submit)="fetch($event, web)">
      <label>
        <span i18n>Address of the picture or PDF</span>
        <input
          #web
          type="url"
          class="form-input"
          maxlength="2048"
          placeholder="https://"
        />
      </label>
      <button class="soft" [disabled]="busy()" i18n>Fetch</button>
    </form>
    <div role="status">
      @if (busy()) {
        <p class="hint" i18n>Adding…</p>
      }
      @for (x of problems(); track $index) {
        <p class="board-problem">{{ x }}</p>
      }
    </div>
    <p class="hint" i18n>
      You can also drop or paste pictures and PDF files. New ones are kept in
      the assets, where you can add their license.
    </p>
  `,
})
export class ImagePanel {
  images = input.required<Item[]>();
  busy = input(false);
  problems = input<string[]>([]);
  pick = output<string>();
  files = output<File[]>();
  web = output<string>();
  page = page;
  query = signal("");
  most = signal(page);
  address = fileAddress;
  found = computed(() => {
    const words = this.query().toLowerCase().split(/\s+/);
    return this.images().filter(({ title }) =>
      words.every((word) => title.toLowerCase().includes(word)),
    );
  });
  shown = computed(() => this.found().slice(0, this.most()));
  drag(event: DragEvent, id: string) {
    event.dataTransfer!.setData(imageType, id);
    event.dataTransfer!.effectAllowed = "copy";
  }
  choose(picker: HTMLInputElement) {
    this.files.emit([...(picker.files ?? [])]);
    picker.value = "";
  }
  fetch(event: Event, field: HTMLInputElement) {
    event.preventDefault();
    if (!field.value.trim()) return;
    this.web.emit(field.value.trim());
    field.value = "";
  }
}
