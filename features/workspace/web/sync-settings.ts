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
  accounts: boolean;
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
  locked: boolean;
  projects: { id: string; title: string }[];
  targets: Target[];
  restartRequired: boolean;
};
const empty = {
  database: "",
  namespace: "",
  useAccounts: false,
  accountsKey: "",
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
    <section class="settings-card">
      <div class="settings-title">
        <div>
          <h2 i18n>External sync</h2>
          <p i18n>Share projects through PostgreSQL and S3 or RustFS.</p>
        </div>
        @if (settings()?.locked) {
          <span class="badge" i18n>Read-only</span>
        }
      </div>
      @if (settings(); as config) {
        @if (config.locked) {
          <p class="settings-banner" role="status" i18n>
            These settings come from the server settings file and are read-only
            here. Edit the file and restart Literalo to change them.
          </p>
        }
        @if (config.restartRequired) {
          <p class="settings-banner" role="status" i18n>
            Restart Literalo to apply the saved settings.
          </p>
        }
        <label
          ><ng-container i18n>Scope</ng-container>
          <select
            class="form-select"
            #scope
            [value]="selected()"
            (change)="select(scope.value)"
          >
            <option value="global" i18n>Global default</option>
            @for (project of config.projects; track project.id) {
              <option [value]="project.id">{{ project.title }}</option>
            }
          </select>
        </label>
        @if (config.locked) {
          @if (target()?.namespace) {
            <dl class="settings-list">
              <div class="col-span-full">
                <dt i18n>Database</dt>
                <dd>{{ target()?.database }}</dd>
              </div>
              <div>
                <dt i18n>Workspace namespace</dt>
                <dd>{{ target()?.namespace }}</dd>
              </div>
              @if (selected() === "global") {
                <div>
                  <dt i18n>Account sync</dt>
                  <dd>
                    @if (target()?.accounts) {
                      <ng-container i18n>On</ng-container>
                    } @else {
                      <ng-container i18n>Off</ng-container>
                    }
                  </dd>
                </div>
              }
              @if (target()?.s3; as s3) {
                <div>
                  <dt i18n>S3 endpoint</dt>
                  <dd>{{ s3.endpoint }}</dd>
                </div>
                <div>
                  <dt i18n>Bucket</dt>
                  <dd>{{ s3.bucket }}</dd>
                </div>
                <div>
                  <dt i18n>Region</dt>
                  <dd>{{ s3.region }}</dd>
                </div>
                <div>
                  <dt i18n>Access key ID</dt>
                  <dd>{{ s3.accessKeyId }}</dd>
                </div>
              }
            </dl>
          } @else {
            <p class="settings-note" i18n>
              The file has no separate target for this scope.
            </p>
          }
        }
        <form (submit)="$event.preventDefault(); submit('save')" novalidate>
          @if (!config.locked) {
            <div class="settings-grid">
              <label class="col-span-full"
                ><ng-container i18n>PostgreSQL connection URL</ng-container>
                <input
                  class="form-input"
                  type="password"
                  autocomplete="off"
                  [formField]="fields.database"
                  [placeholder]="target()?.database ? keepUrl : urlHint"
              /></label>
              <label class="col-span-full"
                ><ng-container i18n>Workspace namespace</ng-container>
                <input
                  class="form-input"
                  [formField]="fields.namespace"
                  placeholder="my-workspace"
              /></label>
              @if (selected() === "global") {
                <label class="switch-row col-span-full">
                  <span i18n>Sync accounts, passwords and passkeys</span>
                  <input
                    class="form-switch"
                    type="checkbox"
                    role="switch"
                    [formField]="fields.useAccounts"
                  />
                </label>
                @if (model().useAccounts) {
                  <div class="col-span-full">
                    <label
                      ><ng-container i18n>Account sync key</ng-container>
                      <input
                        class="form-input"
                        [type]="generated() ? 'text' : 'password'"
                        autocomplete="off"
                        spellcheck="false"
                        [formField]="fields.accountsKey"
                        [placeholder]="target()?.accounts ? keepKey : ''"
                    /></label>
                    <p class="settings-note" i18n>
                      Encrypts accounts before they leave this installation. Use
                      the same key everywhere and store it safely.
                    </p>
                    <button
                      type="button"
                      class="mt-2"
                      (click)="generateKey()"
                      i18n
                    >
                      Generate key
                    </button>
                  </div>
                }
              }
              <label class="switch-row col-span-full">
                <span i18n>Store attachments in S3 or RustFS</span>
                <input
                  class="form-switch"
                  type="checkbox"
                  role="switch"
                  [formField]="fields.useS3"
                />
              </label>
              @if (model().useS3) {
                <label class="col-span-full"
                  ><ng-container i18n>S3 endpoint</ng-container>
                  <input
                    class="form-input"
                    [formField]="fields.endpoint"
                    placeholder="https://storage.example.com"
                /></label>
                <label
                  ><ng-container i18n>Bucket</ng-container>
                  <input class="form-input" [formField]="fields.bucket"
                /></label>
                <label
                  ><ng-container i18n>Region</ng-container>
                  <input class="form-input" [formField]="fields.region"
                /></label>
                <label
                  ><ng-container i18n>Access key ID</ng-container>
                  <input
                    class="form-input"
                    autocomplete="off"
                    [formField]="fields.accessKeyId"
                /></label>
                <label
                  ><ng-container i18n>Secret access key</ng-container>
                  <input
                    class="form-input"
                    type="password"
                    autocomplete="off"
                    [formField]="fields.secretAccessKey"
                    [placeholder]="target()?.s3 ? keepSecret : ''"
                /></label>
              }
            </div>
          }
          @if (target(); as current) {
            <p class="settings-note">
              <ng-container i18n>Source ·</ng-container>&ngsp;
              @switch (current.source) {
                @case ("database") {
                  <ng-container i18n>Saved in Literalo</ng-container>
                }
                @case ("file") {
                  <ng-container i18n>Server settings file</ng-container>
                }
                @default {
                  <ng-container i18n>Default</ng-container>
                }
              }
              @if (!config.locked && current.database) {
                · {{ current.database }}
              }
            </p>
            @if (current.lastTest; as test) {
              <p class="settings-note" role="status">
                <ng-container i18n
                  >Last tested {{ formatTime(test.testedAt) }}</ng-container
                >
                ·
                @if (test.database) {
                  <ng-container i18n>PostgreSQL reachable.</ng-container>
                } @else {
                  <ng-container i18n>PostgreSQL failed.</ng-container>
                }
                @if (test.s3) {
                  <ng-container i18n>S3 bucket reachable.</ng-container>
                } @else if (test.s3 === false) {
                  <ng-container i18n>S3 bucket check failed.</ng-container>
                }
                @if (!test.matchesSaved) {
                  <ng-container i18n
                    >This test used different settings.</ng-container
                  >
                }
              </p>
            } @else {
              <p class="settings-note" i18n>No connection test recorded.</p>
            }
          }
          <div class="settings-actions">
            @if (!config.locked) {
              <button
                type="button"
                [disabled]="busy()"
                (click)="submit('reset')"
                i18n
              >
                Reset to server defaults
              </button>
              <button
                type="button"
                class="mr-auto"
                [disabled]="busy()"
                (click)="submit('disable')"
              >
                @if (selected() === "global") {
                  <ng-container i18n>Disable global sync</ng-container>
                } @else {
                  <ng-container i18n>Use global default</ng-container>
                }
              </button>
            }
            <button
              type="button"
              [disabled]="busy() || fields().invalid()"
              (click)="submit('test')"
              i18n
            >
              Test connection
            </button>
            @if (!config.locked) {
              <button
                type="submit"
                class="primary"
                [disabled]="busy() || fields().invalid()"
                i18n
              >
                Save sync settings
              </button>
            }
          </div>
        </form>
      }
      <p role="status">{{ notice() }}</p>
      <p role="alert">{{ error() }}</p>
    </section>
  `,
})
export class SyncSettings {
  settings = signal<Settings | null>(null);
  selected = signal("global");
  target = signal<Target | null>(null);
  busy = signal(false);
  notice = signal("");
  urlHint = "postgresql://…";
  keepUrl = $localize`Leave blank to keep saved URL`;
  keepKey = $localize`Leave blank to keep saved key`;
  generated = signal(false);
  keepSecret = $localize`Leave blank to keep saved secret`;
  error = signal("");
  model = signal({ ...empty });
  fields = form(this.model, (path) => required(path.namespace));

  formatTime(value: string) {
    return new Date(value).toLocaleString();
  }

  constructor() {
    void this.load();
  }
  async load() {
    try {
      const response = await fetch("/sync-settings");
      if (!response.ok) throw Error();
      this.settings.set(await response.json());
      this.select(this.selected());
    } catch {
      this.error.set($localize`Could not load sync settings.`);
    }
  }

  select(scope: string) {
    this.selected.set(scope);
    this.generated.set(false);
    const target =
      this.settings()?.targets.find((entry) => entry.scope === scope) ?? null;
    this.target.set(target);
    this.fields().reset({
      ...empty,
      namespace: target?.namespace ?? "",
      useAccounts: !!target?.accounts,
      useS3: !!target?.s3,
      ...target?.s3,
    });
    this.error.set("");
    this.notice.set("");
  }

  generateKey() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const accountsKey = btoa(String.fromCharCode(...bytes))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
    this.generated.set(true);
    this.model.update((model) => ({ ...model, accountsKey }));
  }

  async submit(action: "save" | "reset" | "disable" | "test") {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set("");
    this.notice.set("");
    const scope = this.selected();
    const { database, namespace, useAccounts, accountsKey, useS3, ...s3 } =
      this.model();
    try {
      const response = await fetch("/sync-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          scope,
          database,
          namespace,
          accountsKey: useAccounts ? accountsKey : undefined,
          s3: useS3 ? s3 : undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        this.error.set(
          response.status === 400
            ? $localize`Enter a PostgreSQL connection URL, namespace, and complete S3 and account settings if enabled.`
            : $localize`Could not update sync settings.`,
        );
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
        this.notice.set($localize`Settings saved.`);
      }
    } catch {
      this.error.set($localize`Could not complete the request.`);
    } finally {
      this.busy.set(false);
    }
  }
}
