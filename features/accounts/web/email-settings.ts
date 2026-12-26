import { Component, signal } from "@angular/core";
import {
  form,
  FormField,
  applyWhen,
  required,
  min,
  max,
} from "@angular/forms/signals";

type Mode = "off" | "mailpit" | "smtp";
type State = {
  mode: Mode;
  activeMode: Mode;
  source: string;
  restartRequired: boolean;
  allowMailpit: boolean;
  provider: { host: string; port: number; user: string; from: string } | null;
  lastTest: { testedAt: string; ok: boolean } | null;
  outbox: {
    total: number;
    ready: number;
    inFlight: number;
    deferred: number;
    retrying: number;
    recoverable: number;
    nextRetry: number | null;
    oldest: number | null;
  };
};

const date = (value: string | number) => new Date(value).toLocaleString();

@Component({
  selector: "lit-email-outbox",
  template: `
    <section class="settings-card">
      <div class="settings-title">
        <div>
          <h2 i18n>Email outbox</h2>
          <p i18n>Messages waiting for the mail server to accept them.</p>
        </div>
        <button type="button" [disabled]="busy()" (click)="load()" i18n>
          Refresh outbox
        </button>
      </div>
      @if (outbox(); as box) {
        <dl class="settings-stats">
          @for (stat of stats; track stat.key) {
            <div>
              <dt>{{ stat.label }}</dt>
              <dd>{{ box[stat.key] }}</dd>
            </div>
          }
        </dl>
        @if (box.oldest) {
          <p class="settings-note" i18n>
            Oldest queued · {{ date(box.oldest * 1000) }}
          </p>
        }
        @if (box.nextRetry) {
          <p class="settings-note" i18n>
            Next retry · {{ date(box.nextRetry * 1000) }}
          </p>
        }
      }
      <p role="alert">{{ error() }}</p>
    </section>
  `,
})
export class EmailOutbox {
  outbox = signal<State["outbox"] | null>(null);
  error = signal("");
  busy = signal(false);
  date = date;
  stats = [
    { key: "total", label: $localize`Queued` },
    { key: "ready", label: $localize`Ready` },
    { key: "inFlight", label: $localize`Sending` },
    { key: "deferred", label: $localize`Deferred` },
    { key: "retrying", label: $localize`Awaiting retry` },
    { key: "recoverable", label: $localize`Expired leases` },
  ] as const;
  constructor() {
    void this.load();
  }
  async load() {
    this.busy.set(true);
    this.error.set("");
    try {
      const response = await fetch("/email-settings");
      if (!response.ok) throw Error();
      this.outbox.set((await response.json()).outbox);
    } catch {
      this.error.set($localize`Could not load the email outbox.`);
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  selector: "lit-email-settings",
  imports: [FormField],
  template: `
    <section class="settings-card">
      <div class="settings-title">
        <div>
          <h2 i18n>Email delivery</h2>
          <p i18n>How Literalo sends verification and account messages.</p>
        </div>
        @if (state(); as current) {
          <span class="badge" i18n
            >Current · {{ labels[current.activeMode] }}</span
          >
        }
      </div>
      @if (state(); as current) {
        @if (current.restartRequired) {
          <p class="settings-banner" role="status" i18n>
            Restart Literalo to apply the saved email settings.
          </p>
        }
        <form (submit)="$event.preventDefault(); submit('save')">
          <div class="settings-grid">
            <label class="col-span-full"
              ><ng-container i18n>Provider</ng-container>
              <select class="form-select" [formField]="fields.mode">
                <option value="off" i18n>Disabled</option>
                @if (current.allowMailpit) {
                  <option value="mailpit" i18n>Mailpit on this computer</option>
                }
                <option value="smtp">SMTP</option>
              </select>
            </label>
            @if (model().mode === "smtp") {
              <label
                ><ng-container i18n>SMTP host</ng-container>
                <input
                  class="form-input"
                  [formField]="fields.host"
                  placeholder="smtp.example.com"
              /></label>
              <label
                ><ng-container i18n>SMTP port</ng-container>
                <input
                  class="form-input"
                  type="number"
                  [formField]="fields.port"
              /></label>
              <label
                ><ng-container i18n>Username</ng-container>
                <input
                  class="form-input"
                  autocomplete="off"
                  [formField]="fields.user"
              /></label>
              <label
                ><ng-container i18n>Password</ng-container>
                <input
                  class="form-input"
                  type="password"
                  autocomplete="off"
                  [formField]="fields.password"
                  [placeholder]="current.provider ? keepPassword : ''"
              /></label>
              <label class="col-span-full"
                ><ng-container i18n>From address</ng-container>
                <input
                  class="form-input"
                  [formField]="fields.from"
                  placeholder="accounts@example.com"
              /></label>
            }
          </div>
          <p class="settings-note">
            <ng-container i18n>Source ·</ng-container>&ngsp;
            @if (current.source === "database") {
              <ng-container i18n>Saved in Literalo</ng-container>
            } @else {
              <ng-container i18n>Server environment</ng-container>
            }
          </p>
          @if (current.lastTest; as test) {
            <p class="settings-note" role="status">
              <ng-container i18n
                >Last tested {{ date(test.testedAt) }}</ng-container
              >
              ·
              @if (test.ok) {
                <ng-container i18n>Connection successful</ng-container>
              } @else {
                <ng-container i18n>Connection failed</ng-container>
              }
            </p>
          } @else {
            <p class="settings-note" i18n>No connection test recorded.</p>
          }
          <div class="settings-actions">
            <button
              type="button"
              class="mr-auto"
              [disabled]="busy()"
              (click)="submit('reset')"
              i18n
            >
              Reset to environment defaults
            </button>
            <button
              type="button"
              [disabled]="
                busy() || fields().invalid() || model().mode === 'off'
              "
              (click)="submit('test')"
              i18n
            >
              Test connection
            </button>
            <button
              type="submit"
              class="primary"
              [disabled]="busy() || fields().invalid()"
              i18n
            >
              Save email settings
            </button>
          </div>
        </form>
      }
      <p role="alert">{{ error() }}</p>
    </section>
  `,
})
export class EmailSettings {
  state = signal<State | null>(null);
  error = signal("");
  busy = signal(false);
  model = signal({
    mode: "off" as Mode,
    host: "",
    port: 587,
    user: "",
    password: "",
    from: "",
  });
  fields = form(this.model, (root) => {
    applyWhen(
      root,
      () => this.model().mode === "smtp",
      (path) => {
        required(path.host);
        required(path.port);
        min(path.port, 1);
        max(path.port, 65535);
        required(path.user);
        required(path.from);
      },
    );
  });
  date = date;
  labels = { off: $localize`Disabled`, mailpit: "Mailpit", smtp: "SMTP" };
  keepPassword = $localize`Leave blank to keep saved password`;
  constructor() {
    void this.load();
  }
  async load() {
    try {
      const response = await fetch("/email-settings");
      if (!response.ok) throw Error();
      this.update(await response.json(), true);
    } catch {
      this.error.set($localize`Could not load email settings.`);
    }
  }
  private update(data: State, reset: boolean) {
    this.state.set(data);
    if (reset)
      this.fields().reset({
        mode: data.mode,
        host: "",
        port: 587,
        user: "",
        password: "",
        from: "",
        ...data.provider,
      });
  }
  async submit(action: "save" | "reset" | "test") {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set("");
    try {
      const res = await fetch("/email-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...this.model() }),
      });
      if (!res.ok) {
        this.error.set(
          $localize`Check the email delivery settings and try again.`,
        );
        return;
      }
      this.update(await res.json(), action !== "test");
    } catch {
      this.error.set($localize`Could not update email settings.`);
    } finally {
      this.busy.set(false);
    }
  }
}
