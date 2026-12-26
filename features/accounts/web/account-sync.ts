import { Component, signal } from "@angular/core";

type Status = {
  problem: "admin" | "key" | "offline" | null;
  conflicts: number;
  pending: number;
  syncedAt: string | null;
};
@Component({
  selector: "lit-account-sync",
  template: `
    @if (status(); as current) {
      <section class="settings-card mt-4">
        <div class="settings-title">
          <div>
            <h2 i18n>Account sync</h2>
            <p i18n>
              Users, passwords, passkeys, service accounts and avatars.
            </p>
          </div>
          <button type="button" (click)="load()" i18n>Refresh</button>
        </div>
        @switch (current.problem) {
          @case ("admin") {
            <p class="settings-banner" role="status" i18n>
              The external database belongs to a different administrator.
              Accounts are not synced. Use another namespace, or start with an
              empty workspace to join it.
            </p>
          }
          @case ("key") {
            <p class="settings-banner" role="status" i18n>
              The account sync key does not match the external accounts.
            </p>
          }
          @case ("offline") {
            <p class="settings-banner" role="status" i18n>
              The external database is unavailable. Changes are kept here and
              sync later.
            </p>
          }
        }
        @if (current.conflicts) {
          <p class="settings-banner" role="status" i18n>
            Skipped external records: {{ current.conflicts }}. The same email or
            passkey is registered separately here.
          </p>
        }
        <p class="settings-note">
          @if (current.syncedAt) {
            <ng-container i18n
              >Last synced {{ date(current.syncedAt) }}</ng-container
            >
          } @else {
            <ng-container i18n>Not synced since startup</ng-container>
          }
          ·
          <ng-container i18n
            >Waiting to sync: {{ current.pending }}</ng-container
          >
        </p>
      </section>
    }
  `,
})
export class AccountSync {
  status = signal<Status | null>(null);
  constructor() {
    void this.load();
  }
  date(value: string) {
    return new Date(value).toLocaleString();
  }
  async load() {
    const response = await fetch("/account-sync").catch(() => null);
    if (response?.ok) this.status.set(await response.json());
  }
}
