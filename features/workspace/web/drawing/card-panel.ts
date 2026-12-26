import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import type { Item } from "../../../../packages/shared";
import { label } from "../labels";
import { Workspace } from "../workspace";
import { statusOf } from "./card-form";
import { cardKinds, cardWords, signs, type CardKind } from "./cards";

/** Chooses the kind of the next card, or brings a ticket or feature. */
@Component({
  selector: "lit-card-panel",
  template: `
    <div class="card-kinds" role="group" aria-label="Kind" i18n-aria-label>
      @for (x of kinds; track x.id) {
        <button
          type="button"
          [attr.aria-pressed]="kind() === x.id"
          (click)="pick.emit(x.id)"
        >
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path [attr.d]="signs[x.id].d" />
          </svg>
          {{ x.name }}
        </button>
      }
    </div>
    <p class="hint" i18n>
      Click on the board to place the card. Tasks and stories can stand for
      tickets.
    </p>
    <button type="button" class="soft" (click)="insert.emit()" i18n>
      Insert in the middle
    </button>
    @if (all().length) {
      <h2 i18n>Tickets and features</h2>
      <input
        #search
        type="search"
        class="form-input"
        aria-label="Search tickets and features"
        i18n-aria-label
        placeholder="Search…"
        i18n-placeholder
        [value]="query()"
        (input)="query.set(search.value)"
      />
      <ul class="board-list">
        @for (x of found().slice(0, most); track x.id) {
          <li>
            <button type="button" (click)="bring.emit(x)">
              <span>{{ x.title }}</span>
              <small>{{ label(statusOf(x) || x.kind) }}</small>
            </button>
          </li>
        } @empty {
          <li class="hint" i18n>Nothing found.</li>
        }
      </ul>
      @if (found().length > most) {
        <p class="hint" i18n>Search to find the others.</p>
      }
    }
  `,
})
export class CardPanel {
  private store = inject(Workspace);
  project = input.required<string>();
  kind = input.required<CardKind>();
  pick = output<CardKind>();
  insert = output();
  bring = output<Item>();
  label = label;
  signs = signs;
  statusOf = statusOf;
  most = 40;
  kinds = cardKinds.map((id) => ({ id, name: cardWords[id] }));
  query = signal("");
  all = computed(() =>
    this.store
      .items()
      .filter(
        ({ kind, parent }) =>
          (kind === "Ticket" || kind === "Feature") &&
          parent === this.project(),
      ),
  );
  found = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.all().filter((x) => x.title.toLowerCase().includes(query));
  });
}
