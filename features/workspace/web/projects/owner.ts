import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { Workspace, type OwnerAccount } from "../workspace";

/** Finds verified accounts. Only a chosen account becomes the owner. */
@Component({
  selector: "lit-owner",
  host: { class: "owner-picker" },
  template: `
    <span class="owner-label" i18n>Owner</span>
    @if (value(); as id) {
      <div class="owner-selection">
        @if (selected(); as owner) {
          <span>{{ owner.name }} · {{ owner.email }}</span>
        } @else if (store.missingOwners().has(id)) {
          <span i18n
            >This owner is no longer available. Remove it to save changes.</span
          >
        } @else {
          <span i18n>Loading account…</span>
        }
        <button
          type="button"
          aria-label="Clear owner"
          i18n-aria-label
          (click)="choose(undefined)"
          i18n
        >
          Remove
        </button>
      </div>
    } @else {
      <input
        class="form-input"
        type="search"
        role="combobox"
        aria-label="Owner"
        i18n-aria-label
        aria-autocomplete="list"
        aria-controls="owner-options"
        [attr.aria-expanded]="expanded()"
        [attr.aria-activedescendant]="
          active() >= 0 ? 'owner-option-' + active() : null
        "
        autocomplete="off"
        [value]="query()"
        (input)="search($any($event.target).value)"
        (keydown)="key($event)"
        (blur)="expanded.set(false)"
        placeholder="Search accounts by name or email"
        i18n-placeholder
      />
      @if (expanded()) {
        <ul id="owner-options" class="owner-options" role="listbox">
          @for (user of suggestions(); track user.id; let i = $index) {
            <li
              role="option"
              [id]="'owner-option-' + i"
              [attr.aria-selected]="active() === i"
              (pointerdown)="$event.preventDefault()"
              (click)="choose(user)"
            >
              <strong>{{ user.name }}</strong>
              <span>{{ user.email }}</span>
            </li>
          }
        </ul>
      }
    }
    @if (status()) {
      <span class="owner-status" role="status">{{ status() }}</span>
    }
  `,
})
export class OwnerPicker {
  store = inject(Workspace);
  value = input<string>();
  changed = output<string | undefined>();
  selected = computed(() => this.store.ownerAccounts()[this.value() ?? ""]);
  query = signal("");
  suggestions = signal<OwnerAccount[]>([]);
  expanded = signal(false);
  active = signal(-1);
  status = signal("");
  private timer: ReturnType<typeof setTimeout> | undefined;
  private request = 0;
  private reset() {
    clearTimeout(this.timer);
    this.request++;
    this.suggestions.set([]);
    this.expanded.set(false);
    this.active.set(-1);
    this.status.set("");
  }
  choose(user?: OwnerAccount) {
    this.reset();
    this.query.set("");
    if (user) this.store.rememberOwners([user]);
    this.changed.emit(user?.id);
  }
  search(query: string) {
    this.reset();
    this.query.set(query);
    const value = query.trim();
    if (value.length < 2) return;
    this.expanded.set(true);
    this.status.set($localize`Searching accounts…`);
    const request = this.request;
    this.timer = setTimeout(async () => {
      try {
        const response = await fetch(
          "/accounts/search?" + new URLSearchParams({ q: value }),
        );
        if (!response.ok) throw new Error("Account search failed");
        const users: OwnerAccount[] = await response.json();
        if (request !== this.request) return;
        this.suggestions.set(users);
        this.status.set(
          users.length
            ? $localize`Matching accounts: ${users.length}:count:`
            : $localize`No matching accounts.`,
        );
      } catch {
        if (request === this.request)
          this.status.set($localize`Could not load account suggestions.`);
      }
    }, 250);
  }
  key(event: KeyboardEvent) {
    const count = this.suggestions().length;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && count) {
      event.preventDefault();
      this.expanded.set(true);
      const from = this.active() < 0 && step < 0 ? 0 : this.active();
      this.active.set((from + step + count) % count);
    } else if (event.key === "Enter" && this.expanded() && this.active() >= 0) {
      event.preventDefault();
      this.choose(this.suggestions()[this.active()]);
    } else if (event.key === "Escape" && this.expanded()) {
      event.preventDefault();
      this.expanded.set(false);
      this.active.set(-1);
    }
  }
}
