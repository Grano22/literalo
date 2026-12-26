import {
  afterNextRender,
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  signal,
} from "@angular/core";
import { optionIcon } from "./editor";
import { label } from "./labels";
import { Person } from "./person";

let count = 0;

/** A value that is edited where it is shown, and saves by itself. */
@Component({
  selector: "lit-inline",
  imports: [Person],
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
        } @else if (kind() === "day") {
          <input
            type="date"
            class="form-input"
            [value]="shown()"
            [attr.aria-label]="name()"
            [attr.aria-invalid]="!!problem()"
            (input)="type($any($event.target).value)"
            (focus)="focused = true"
            (blur)="focused = false; commit()"
            (keydown)="key($event)"
          />
        } @else if (kind() === "person") {
          <lit-person
            [key]="id"
            [name]="name()"
            [hint]="hint()"
            [value]="shown()"
            (valueChange)="type($event)"
            (focusin)="focused = true"
            (focusout)="focused = false; commit()"
            (keydown)="key($event)"
          />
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
  kind = input<"text" | "day" | "person">("text");
  id = "inline-" + ++count;
  /** Enter starts a new line instead of saving. */
  long = input(false);
  required = input(false);
  /** Hides the visible name where the place explains the value. */
  bare = input(false);
  limit = input(12000);
  /** Returns what is wrong with a value, or an empty text. */
  check = input<(value: string) => string>(() => "");
  save = input.required<(value: string) => Promise<boolean>>();
  /** The whole state of an edit, or null while the value is only shown. */
  private edit = signal<{
    text: string;
    /** The value this edit started from. */
    from: string;
    saving: boolean;
    /** Asked to save again while a save was running. */
    again?: boolean;
    problem: string;
  } | null>(null);
  private current = computed(() => this.value() ?? "");
  shown = computed(() => this.edit()?.text ?? this.current());
  saving = computed(() => !!this.edit()?.saving);
  problem = computed(() => this.edit()?.problem ?? "");
  focused = false;
  private injector = inject(Injector);
  constructor() {
    // A repeated save may succeed outside this field.
    effect(() => {
      if (this.problem() && this.edit()?.text.trim() === this.current())
        this.edit.set(null);
    });
  }
  type(text: string) {
    const { from = this.current(), saving = false } = this.edit() ?? {};
    this.edit.set({ text, from, saving, problem: "" });
  }
  key(event: KeyboardEvent) {
    if (event.isComposing) return;
    if (event.key === "Escape") this.edit.set(null);
    else if (
      event.key === "Enter" &&
      (!this.long() || event.metaKey || event.ctrlKey)
    ) {
      event.preventDefault();
      void this.commit();
    }
  }
  leave(event: Event) {
    if (this.edit()) event.preventDefault();
  }
  async commit(): Promise<void> {
    const edit = this.edit();
    if (!edit) return;
    if (edit.saving) return this.edit.set({ ...edit, again: true });
    const next = edit.text.trim();
    const from = this.current();
    if (next === from) return this.edit.set(null);
    const problem =
      this.required() && !next
        ? $localize`Enter a value to continue.`
        : this.check()(next);
    if (problem) return this.edit.set({ ...edit, problem });
    if (from !== edit.from)
      return this.edit.set({
        ...edit,
        from,
        problem: $localize`Changed elsewhere to “${from}:value:”. Press Enter to replace it, or Escape to keep it.`,
      });
    this.edit.set({ ...edit, saving: true, problem: "" });
    const saved = await this.save()(next);
    // The saved value arrives as an input with the next render.
    await new Promise<void>((done) =>
      afterNextRender(done, { injector: this.injector }),
    );
    const now = this.edit();
    if (!now) return;
    if (!saved)
      return this.edit.set({
        ...now,
        saving: false,
        again: false,
        problem: $localize`Not saved. Your text is still here.`,
      });
    if (now.text === edit.text) return this.edit.set(null);
    this.edit.set({ ...now, from: next, saving: false, again: false });
    if (now.again || !this.focused) await this.commit();
  }
}
