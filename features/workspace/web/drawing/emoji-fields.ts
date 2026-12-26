import { Component, computed, input, output, signal } from "@angular/core";
import { isEmoji } from "../../../../packages/shared";
import type { Chosen } from "./reactions";

/** Adds an emoji to objects, and tells who chose which. */
@Component({
  selector: "lit-emoji-fields",
  template: `
    @if (chosen().length) {
      <ul class="emoji-people">
        @for (x of chosen(); track x.emoji) {
          <li>
            <button
              type="button"
              [attr.aria-pressed]="x.mine"
              (click)="pick.emit(x.emoji)"
            >
              {{ x.emoji }} {{ x.names.length }}
            </button>
            <span>{{ x.names.join(", ") }}</span>
          </li>
        }
      </ul>
    }
    <div class="emoji-grid" role="group" aria-label="Emojis" i18n-aria-label>
      @for (x of emojis; track x) {
        <button
          type="button"
          [attr.aria-pressed]="own().has(x)"
          (click)="pick.emit(x)"
        >
          {{ x }}
        </button>
      }
    </div>
    <form (submit)="$event.preventDefault(); other(field)">
      <label for="other-emoji" i18n>Another emoji</label>
      <div class="emoji-other">
        <input
          #field
          id="other-emoji"
          class="form-input"
          autocomplete="off"
          maxlength="40"
          aria-describedby="other-emoji-problem"
        />
        <button class="primary" i18n>Add</button>
      </div>
      <p id="other-emoji-problem" class="board-problem" role="alert">
        {{ problem() }}
      </p>
    </form>
  `,
})
export class EmojiFields {
  chosen = input<Chosen[]>([]);
  pick = output<string>();
  problem = signal("");
  own = computed(
    () => new Set(this.chosen().flatMap((x) => (x.mine ? x.emoji : []))),
  );
  emojis = [
    ...["👍", "👎", "❤️", "🎉", "😀", "😂", "🥰", "🤔"],
    ...["😮", "😢", "👏", "🙏", "🔥", "⭐", "💡", "🚀"],
    ...["✅", "❌", "❓", "❗", "👀", "💯", "🐛", "⏳"],
  ];
  other(field: HTMLInputElement) {
    const text = field.value.trim();
    const known = isEmoji(text);
    this.problem.set(known ? "" : $localize`Enter exactly one emoji.`);
    if (!known) return;
    field.value = "";
    this.pick.emit(text);
  }
}
