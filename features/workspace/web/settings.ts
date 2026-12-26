import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
} from "@angular/core";
import { SyncSettings } from "./sync-settings";

const tabs = [
  {
    id: "accounts",
    label: $localize`Accounts`,
    icon: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5a6.5 6.5 0 0 1 3.5 5.5",
    admin: false,
  },
  {
    id: "registration",
    label: $localize`Self-registration`,
    icon: "M8 15a4 4 0 1 1 3.5-6H21v4h-2v3h-4v-3h-3.5A4 4 0 0 1 8 15zM8 11h.01",
    admin: false,
  },
  {
    id: "email",
    label: $localize`Email delivery`,
    icon: "M3 6h18v12H3zM3 7l9 7 9-7",
    admin: true,
  },
  {
    id: "outbox",
    label: $localize`Email outbox`,
    icon: "M4 13v6h16v-6M4 13l3-8h10l3 8M4 13h5l1 3h4l1-3h5",
    admin: true,
  },
  {
    id: "sync",
    label: $localize`External sync`,
    icon: "M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5",
    admin: true,
  },
  {
    id: "plugins",
    label: $localize`Plugins`,
    icon: "M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3",
    admin: true,
  },
] as const;

@Component({
  selector: "lit-settings",
  imports: [SyncSettings],
  template: `
    <main>
      <div class="heading">
        <div>
          <ng-content select="[crumbs]" />
          <h1 tabindex="-1" i18n>Settings</h1>
        </div>
      </div>
      <div class="settings-layout">
        <div
          class="settings-tabs"
          role="tablist"
          aria-orientation="vertical"
          aria-label="Settings"
          i18n-aria-label
          (keydown)="move($event)"
        >
          @for (item of tabs(); track item.id) {
            <button
              type="button"
              role="tab"
              [id]="'settings-tab-' + item.id"
              [attr.aria-controls]="'settings-panel-' + item.id"
              [attr.aria-selected]="tab() === item.id"
              [tabindex]="tab() === item.id ? 0 : -1"
              (click)="tab.set(item.id)"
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
                <path [attr.d]="item.icon" />
              </svg>
              {{ item.label }}
            </button>
          }
        </div>
        <div class="settings-panels">
          @for (item of tabs(); track item.id) {
            <div
              role="tabpanel"
              [id]="'settings-panel-' + item.id"
              [attr.aria-labelledby]="'settings-tab-' + item.id"
              [hidden]="tab() !== item.id"
            >
              @switch (item.id) {
                @case ("accounts") {
                  <ng-content select="[accounts]" />
                }
                @case ("registration") {
                  <ng-content select="[registration]" />
                }
                @case ("email") {
                  <ng-content select="[email]" />
                }
                @case ("outbox") {
                  <ng-content select="[outbox]" />
                }
                @case ("sync") {
                  <lit-sync-settings />
                  <ng-content select="[sync]" />
                }
                @case ("plugins") {
                  <ng-content select="[plugins]" />
                }
              }
            </div>
          }
        </div>
      </div>
    </main>
  `,
})
export class Settings {
  /** Members see only their own settings. The server checks this too. */
  admin = input.required<boolean>();
  tabs = computed(() => tabs.filter((item) => this.admin() || !item.admin));
  tab = signal<(typeof tabs)[number]["id"]>("accounts");
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  move(event: KeyboardEvent) {
    const shown = this.tabs();
    const last = shown.length - 1;
    const index = shown.findIndex((item) => item.id === this.tab());
    const next = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowRight: index === last ? 0 : index + 1,
      ArrowUp: index ? index - 1 : last,
      ArrowLeft: index ? index - 1 : last,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    this.tab.set(shown[next].id);
    this.host.nativeElement
      .querySelector<HTMLElement>("#settings-tab-" + shown[next].id)
      ?.focus();
  }
}
