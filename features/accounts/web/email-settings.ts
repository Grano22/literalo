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

@Component({
  selector: "lit-email-settings",
  imports: [FormField],
  template: `
    <details class="mt-4" (toggle)="open($event)">
      <summary i18n>Email delivery settings</summary>
      @if (state(); as current) {
        <small
          >Source · {{ current.source }} · Active delivery ·
          {{ current.activeMode }}</small
        >
        @if (current.restartRequired) {
          <p role="status">
            Restart Literalo to apply the saved email settings.
          </p>
        }
        <form (submit)="$event.preventDefault(); submit('save')">
          <label
            >Provider
            <select class="form-select" [formField]="fields.mode">
              <option value="off">Disabled</option>
              @if (current.allowMailpit) {
                <option value="mailpit">Mailpit on this computer</option>
              }
              <option value="smtp">SMTP</option>
            </select>
          </label>
          @if (model().mode === "smtp") {
            <label
              >SMTP host <input class="form-input" [formField]="fields.host"
            /></label>
            <label
              >SMTP port
              <input class="form-input" type="number" [formField]="fields.port"
            /></label>
            <label
              >Username <input class="form-input" [formField]="fields.user"
            /></label>
            <label
              >Password
              <input
                class="form-input"
                type="password"
                autocomplete="off"
                [formField]="fields.password"
                [placeholder]="
                  current.provider ? 'Leave blank to keep saved password' : ''
                "
            /></label>
            <label
              >From address
              <input
                class="form-input"
                [formField]="fields.from"
                placeholder="accounts@example.com"
            /></label>
          }
          <button
            type="button"
            [disabled]="busy() || fields().invalid() || model().mode === 'off'"
            (click)="submit('test')"
          >
            Test connection
          </button>
          <button
            type="submit"
            class="primary"
            [disabled]="busy() || fields().invalid()"
          >
            Save email settings
          </button>
        </form>
        <button type="button" [disabled]="busy()" (click)="submit('reset')">
          Reset to environment defaults
        </button>
        @if (current.lastTest; as test) {
          <p role="status">
            Last tested {{ date(test.testedAt) }} ·
            {{ test.ok ? "Connection successful" : "Connection failed" }}
          </p>
        } @else {
          <small>No connection test recorded.</small>
        }
        <h2 class="mt-4" i18n>Email outbox</h2>
        <p>
          {{ current.outbox.total }} queued · {{ current.outbox.ready }} ready ·
          {{ current.outbox.inFlight }} sending ·
          {{ current.outbox.deferred }} deferred
        </p>
        <p>
          {{ current.outbox.retrying }} awaiting retry ·
          {{ current.outbox.recoverable }} expired leases
        </p>
        @if (current.outbox.oldest) {
          <small
            >Oldest queued · {{ date(current.outbox.oldest * 1000) }}</small
          >
        }
        @if (current.outbox.nextRetry) {
          <small
            >Next retry · {{ date(current.outbox.nextRetry * 1000) }}</small
          >
        }
        <button type="button" [disabled]="busy()" (click)="load(false)">
          Refresh outbox
        </button>
      }
      <p role="alert">{{ error() }}</p>
    </details>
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
  date(value: string | number) {
    return new Date(value).toLocaleString();
  }
  open(event: Event) {
    if ((event.target as HTMLDetailsElement).open) void this.load(true);
  }
  async load(reset: boolean) {
    try {
      const response = await fetch("/email-settings");
      if (!response.ok) throw Error();
      this.update(await response.json(), reset);
    } catch {
      this.error.set("Could not load email settings.");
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
        this.error.set("Check the email delivery settings and try again.");
        return;
      }
      this.update(await res.json(), action !== "test");
    } catch {
      this.error.set("Could not update email settings.");
    } finally {
      this.busy.set(false);
    }
  }
}
