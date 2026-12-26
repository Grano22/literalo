import { Component, computed, effect, input, signal } from "@angular/core";
import { optionIcon } from "../editor";
import { label } from "../labels";

/** A value that is edited where it is shown, and saves by itself. */
@Component({
  selector: "lit-inline",
  host: { "(window:beforeunload)": "leave($event)" },
  template: `
    <label class="inline" [class.failed]="problem()">
      <span class="inline-label" [class.sr-only]="bare()">{{ name() }}</span>
      <span class="inline-box">
        @if (options(); as list) {
          <select
            class="form-select"
            [attr.aria-label]="name()"
            [disabled]="saving()"
            (change)="type($any($event.target).value); commit()"
          >
            <option value="" [selected]="!shown()" i18n>Unspecified</option>
            @for (option of list; track option) {
              <option [value]="option" [selected]="option === shown()">
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.9"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path [attr.d]="optionIcon(option, $index)" /></svg
                >{{ label(option) }}
              </option>
            }
          </select>
        } @else {
          <textarea
            class="form-textarea"
            rows="1"
            [value]="shown()"
            [placeholder]="hint()"
            [attr.maxlength]="limit()"
            [attr.aria-required]="required()"
            [attr.aria-invalid]="!!problem()"
            (input)="type($any($event.target).value)"
            (focus)="focused = true"
            (blur)="focused = false; commit()"
            (keydown)="key($event)"
          ></textarea>
          <svg
            class="inline-pencil"
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M4 20l5-1L21 7l-4-4L5 15z M14 6l4 4" />
          </svg>
        }
      </span>
    </label>
    @if (problem()) {
      <span class="inline-problem" role="alert">{{ problem() }}</span>
    }
  `,
})
export class Inline {
  optionIcon = optionIcon;
  label = label;
  name = input.required<string>();
  value = input<string>();
  hint = input("");
  options = input<readonly string[]>();
  /** Enter starts a new line instead of saving. */
  long = input(false);
  required = input(false);
  /** Hides the visible name where the place explains the value. */
  bare = input(false);
  limit = input(12000);
  save = input.required<(value: string) => Promise<boolean>>();
  private draft = signal<string | null>(null);
  shown = computed(() => this.draft() ?? this.value() ?? "");
  saving = signal(false);
  problem = signal("");
  focused = false;
  private original = "";
  constructor() {
    // A repeated save may succeed outside this field.
    effect(() => {
      if (this.problem() && this.draft()?.trim() === (this.value() ?? "")) {
        this.draft.set(null);
        this.problem.set("");
      }
    });
  }
  type(text: string) {
    if (this.draft() === null) this.original = this.value() ?? "";
    this.draft.set(text);
    this.problem.set("");
  }
  key(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      this.draft.set(null);
      this.problem.set("");
    } else if (
      event.key === "Enter" &&
      (!this.long() || event.metaKey || event.ctrlKey)
    ) {
      event.preventDefault();
      void this.commit();
    }
  }
  leave(event: Event) {
    if (this.draft() !== null) event.preventDefault();
  }
  async commit(): Promise<void> {
    const typed = this.draft();
    if (typed === null || this.saving()) return;
    const next = typed.trim();
    const current = this.value() ?? "";
    if (next === current) {
      this.draft.set(null);
      return;
    }
    if (this.required() && !next) {
      this.problem.set($localize`Enter a value to continue.`);
      return;
    }
    if (current !== this.original) {
      this.original = current;
      this.problem.set(
        $localize`Changed elsewhere to “${current}:value:”. Press Enter to replace it, or Escape to keep it.`,
      );
      return;
    }
    this.problem.set("");
    this.saving.set(true);
    const saved = await this.save()(next);
    this.saving.set(false);
    if (!saved) {
      this.problem.set($localize`Not saved. Your text is still here.`);
      return;
    }
    this.original = next;
    if (this.draft() === typed) this.draft.set(null);
    else if (!this.focused) await this.commit();
  }
}
