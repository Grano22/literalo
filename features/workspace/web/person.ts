import { Component, input, model, signal } from "@angular/core";
import type { FormValueControl } from "@angular/forms/signals";
import type { OwnerAccount } from "./workspace";

/** A name. Accounts are suggested, but teams and guests fit as well. */
@Component({
  selector: "lit-person",
  template: `
    <input
      #field
      class="form-input"
      type="text"
      autocomplete="off"
      maxlength="120"
      [id]="key()"
      [attr.list]="key() + '-names'"
      [attr.aria-label]="name() || null"
      [placeholder]="hint()"
      [value]="value()"
      (input)="type(field.value)"
    />
    <datalist [id]="key() + '-names'">
      @for (name of names(); track name) {
        <option [value]="name"></option>
      }
    </datalist>
  `,
})
export class Person implements FormValueControl<string> {
  key = input.required<string>();
  name = input("");
  hint = input("");
  value = model("");
  names = signal<string[]>([]);
  private timer?: ReturnType<typeof setTimeout>;
  private asked = 0;
  type(text: string) {
    this.value.set(text);
    clearTimeout(this.timer);
    const asked = ++this.asked;
    const q = text.trim();
    if (q.length < 2) return;
    this.timer = setTimeout(async () => {
      try {
        const response = await fetch(
          "/accounts/search?" + new URLSearchParams({ q }),
        );
        if (!response.ok || asked !== this.asked) return;
        const found: OwnerAccount[] = await response.json();
        this.names.set([...new Set(found.map(({ name }) => name))]);
      } catch {
        // Without suggestions the name can still be typed.
      }
    }, 250);
  }
}
