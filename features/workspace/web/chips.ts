import { Component, computed, input, linkedSignal } from "@angular/core";

export type Chip = { id: string; label: string; count: number };

/** Chips that show only some kinds of things. None means all of them. */
@Component({
  selector: "lit-chips",
  template: `
    @if (chips().length > 1) {
      <div class="chips" role="group" [attr.aria-label]="name()">
        @for (chip of chips(); track chip.id) {
          <button
            type="button"
            [attr.aria-pressed]="active().has(chip.id)"
            (click)="toggle(chip.id)"
          >
            {{ chip.label }} · {{ chip.count }}
          </button>
        }
        @if (active().size) {
          <button type="button" class="chips-all" (click)="chosen.set([])" i18n>
            Show all
          </button>
        }
      </div>
    }
  `,
})
export class Chips {
  chips = input.required<Chip[]>();
  /** What the chips are about, for people who do not see them. */
  name = input.required<string>();
  /** Another project starts without a choice. */
  scope = input("");
  chosen = linkedSignal<string, string[]>({
    source: this.scope,
    computation: () => [],
  });
  /** A kind that is gone cannot hide the rest. */
  active = computed(
    () =>
      new Set(
        this.chosen().filter((id) => this.chips().some((x) => x.id === id)),
      ),
  );
  shows = (id: string) => !this.active().size || this.active().has(id);
  toggle(id: string) {
    this.chosen.update((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );
  }
}
/** Counts things by their kind, in the order in which kinds are given. */
export function countKinds(ids: string[], order: [string, string][]): Chip[] {
  return order.flatMap(([id, label]) => {
    const count = ids.filter((x) => x === id).length;
    return count ? [{ id, label, count }] : [];
  });
}
