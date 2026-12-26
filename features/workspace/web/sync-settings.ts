import { Component, signal } from "@angular/core";
import { form, FormField, required } from "@angular/forms/signals";

type TestResult = {
  testedAt: string;
  database: boolean;
  s3: boolean | null;
  matchesSaved: boolean;
};
type Target = {
  scope: string;
  source: string;
  namespace: string;
  database: string;
  lastTest: TestResult | null;
  s3: {
    endpoint: string;
    bucket: string;
    region: string;
    accessKeyId: string;
  } | null;
};
type Settings = {
  projects: { id: string; title: string }[];
  targets: Target[];
  restartRequired: boolean;
};
const empty = {
  database: "",
  namespace: "",
  useS3: false,
  endpoint: "",
  bucket: "",
  region: "us-east-1",
  accessKeyId: "",
  secretAccessKey: "",
};

@Component({
  selector: "lit-sync-settings",
  imports: [FormField],
  template: `
    <details class="mt-4" (toggle)="open($event)">
      <summary i18n>External sync settings</summary>
      @if (settings(); as config) {
        @if (config.restartRequired) {
          <p role="status" i18n>
            Restart Literalo to apply the saved settings.
          </p>
        }
        <label
          >Scope
          <select
            class="form-select"
            #scope
            [value]="selected()"
            (change)="select(scope.value)"
          >
            <option value="global">Global default</option>
            @for (project of config.projects; track project.id) {
              <option [value]="project.id">{{ project.title }}</option>
            }
          </select>
        </label>
        @if (target(); as current) {
          <p>
            Source ·
            {{
              current.source === "database"
                ? "Saved in Literalo"
                : current.source === "file"
                  ? "Server settings file"
                  : "Default"
            }}
          </p>
          @if (current.database) {
            <small>Saved database · {{ current.database }}</small>
          }
          @if (current.lastTest; as test) {
            <div class="mt-2 text-sm" role="status">
              <strong>Last tested {{ formatTime(test.testedAt) }}</strong>
              <p>
                PostgreSQL {{ test.database ? "reachable" : "failed" }}.
                @if (test.s3 !== null) {
                  S3 bucket {{ test.s3 ? "reachable" : "check failed" }}.
                }
                @if (!test.matchesSaved) {
                  This test used different settings.
                }
              </p>
            </div>
          } @else {
            <small>No connection test recorded.</small>
          }
        }
        <form (submit)="$event.preventDefault(); submit('save')" novalidate>
          <label
            >PostgreSQL connection URL
            <input
              class="form-input"
              type="password"
              autocomplete="off"
              [formField]="fields.database"
              [placeholder]="
                target()?.database
                  ? 'Leave blank to keep saved URL'
                  : 'postgresql://…'
              "
            />
          </label>
          <label
            >Workspace namespace
            <input
              class="form-input"
              [formField]="fields.namespace"
              placeholder="my-workspace"
          /></label>
          <label
            ><input
              class="form-checkbox"
              type="checkbox"
              [formField]="fields.useS3"
            />
            Store attachments in S3 or RustFS</label
          >
          @if (model().useS3) {
            <label
              >S3 endpoint
              <input
                class="form-input"
                [formField]="fields.endpoint"
                placeholder="https://storage.example.com"
            /></label>
            <label
              >Bucket <input class="form-input" [formField]="fields.bucket"
            /></label>
            <label
              >Region <input class="form-input" [formField]="fields.region"
            /></label>
            <label
              >Access key ID
              <input class="form-input" [formField]="fields.accessKeyId"
            /></label>
            <label
              >Secret access key
              <input
                class="form-input"
                type="password"
                autocomplete="off"
                [formField]="fields.secretAccessKey"
                [placeholder]="
                  target()?.s3 ? 'Leave blank to keep saved secret' : ''
                "
            /></label>
          }
          <button
            type="button"
            [disabled]="busy() || fields().invalid()"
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
            Save sync settings
          </button>
        </form>
        <button
          type="button"
          [disabled]="busy()"
          (click)="submit('reset')"
          i18n
        >
          Reset to server defaults
        </button>
        <button type="button" [disabled]="busy()" (click)="submit('disable')">
          {{
            selected() === "global"
              ? "Disable global sync"
              : "Use global default"
          }}
        </button>
      }
      <p role="status">{{ notice() }}</p>
      <p role="alert">{{ error() }}</p>
    </details>
  `,
})
export class SyncSettings {
  settings = signal<Settings | null>(null);
  selected = signal("global");
  target = signal<Target | null>(null);
  busy = signal(false);
  notice = signal("");
  error = signal("");
  model = signal({ ...empty });
  fields = form(this.model, (path) => required(path.namespace));

  formatTime(value: string) {
    return new Date(value).toLocaleString();
  }

  async open(event: Event) {
    if (!(event.target as HTMLDetailsElement).open) return;
    try {
      const response = await fetch("/sync-settings");
      if (!response.ok) throw Error();
      this.settings.set(await response.json());
      this.select(this.selected());
    } catch {
      this.error.set("Could not load sync settings.");
    }
  }

  select(scope: string) {
    this.selected.set(scope);
    const target =
      this.settings()?.targets.find((entry) => entry.scope === scope) ?? null;
    this.target.set(target);
    this.fields().reset({
      ...empty,
      namespace: target?.namespace ?? "",
      useS3: !!target?.s3,
      ...target?.s3,
    });
    this.error.set("");
    this.notice.set("");
  }

  async submit(action: "save" | "reset" | "disable" | "test") {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set("");
    this.notice.set("");
    const scope = this.selected();
    const { database, namespace, useS3, ...s3 } = this.model();
    try {
      const response = await fetch("/sync-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          scope,
          database,
          namespace,
          s3: useS3 ? s3 : undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        this.error.set(data.error ?? "Could not update sync settings.");
        return;
      }
      this.settings.set(data);
      if (action === "test") {
        if (this.selected() === scope)
          this.target.set(
            data.targets.find((entry: Target) => entry.scope === scope) ?? null,
          );
      } else {
        this.select(scope);
        this.notice.set("Settings saved.");
      }
    } catch {
      this.error.set("Could not complete the request.");
    } finally {
      this.busy.set(false);
    }
  }
}
