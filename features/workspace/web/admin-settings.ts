import { Component, ElementRef, inject, signal } from "@angular/core";
import { SyncSettings } from "./sync-settings";

const tabs = [
  {
    id: "email",
    label: $localize`Email delivery`,
    icon: "M3 6h18v12H3zM3 7l9 7 9-7",
  },
  {
    id: "outbox",
    label: $localize`Email outbox`,
    icon: "M4 13v6h16v-6M4 13l3-8h10l3 8M4 13h5l1 3h4l1-3h5",
  },
  {
    id: "sync",
    label: $localize`External sync`,
    icon: "M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5",
  },
] as const;

@Component({
  selector: "lit-admin-settings",
  imports: [SyncSettings],
  template: `
    <main>
      <div class="heading">
        <div>
          <small i18n>SERVER</small>
          <h1 i18n>Admin settings</h1>
        </div>
      </div>
      <div class="settings-layout">
        <div
          class="settings-tabs"
          role="tablist"
          aria-orientation="vertical"
          aria-label="Admin settings"
          i18n-aria-label
          (keydown)="move($event)"
        >
          @for (item of tabs; track item.id) {
            <button
              type="button"
              role="tab"
              [id]="'admin-tab-' + item.id"
              [attr.aria-controls]="'admin-panel-' + item.id"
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
          @for (item of tabs; track item.id) {
            <div
              role="tabpanel"
              [id]="'admin-panel-' + item.id"
              [attr.aria-labelledby]="'admin-tab-' + item.id"
              [hidden]="tab() !== item.id"
            >
              @switch (item.id) {
                @case ("email") {
                  <ng-content select="[email]" />
                }
                @case ("outbox") {
                  <ng-content select="[outbox]" />
                }
                @case ("sync") {
                  <lit-sync-settings />
                  <ng-content select="[accounts]" />
                }
              }
            </div>
          }
        </div>
      </div>
    </main>
  `,
})
export class AdminSettings {
  tabs = tabs;
  tab = signal<(typeof tabs)[number]["id"]>("email");
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  move(event: KeyboardEvent) {
    const last = tabs.length - 1;
    const index = tabs.findIndex((item) => item.id === this.tab());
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
    this.tab.set(tabs[next].id);
    this.host.nativeElement
      .querySelector<HTMLElement>("#admin-tab-" + tabs[next].id)
      ?.focus();
  }
}
