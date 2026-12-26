import { Component, computed, input, signal } from "@angular/core";
import {
  access,
  call,
  expiry,
  type Grant,
  GrantFields,
  grantFrom,
  missing,
  type Project,
  reach,
} from "./grant";

type Token = Grant & {
  id: string;
  expires: number;
  capacity: number;
  used: number;
};
export type Registration = {
  settings: { enabled: boolean; scopes: string[]; all: boolean; days: number };
  asking: { name: string } | null;
  tokens: Token[];
  /** Accounts an asking agent may continue. */
  accounts: (Grant & { id: string; expires: number })[];
  previous: string | null;
  projects: Project[];
};
const harnesses = [
  { id: "claude-code", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "gemini-cli", label: "Gemini CLI" },
  { id: "agent", label: $localize`Other (JSON)` },
];
/** Configuration that a harness keeps, so it needs no memory of its own. */
function configuration(harness: string, token: string) {
  const address = location.origin + "/mcp";
  const url = token ? address + "?agent=" + harness : address;
  const bearer = "Bearer " + token;
  if (harness === "claude-code")
    return (
      `claude mcp add --transport http literalo "${url}"` +
      (token
        ? ` --header "Authorization: ${bearer}"`
        : "\nclaude mcp login literalo")
    );
  if (harness === "codex")
    return token
      ? `[mcp_servers.literalo]\nurl = "${url}"\nhttp_headers = { Authorization = "${bearer}" }`
      : `codex mcp add literalo --url "${url}"\ncodex mcp login literalo`;
  return JSON.stringify(
    {
      mcpServers: {
        literalo: {
          [harness === "gemini-cli" ? "httpUrl" : "url"]: url,
          ...(token ? { headers: { Authorization: bearer } } : {}),
        },
      },
    },
    null,
    2,
  );
}

@Component({
  selector: "lit-self-registration",
  imports: [GrantFields],
  template: `
    @if (data(); as setup) {
      <section class="settings-card">
        <div class="settings-title">
          <div>
            <h2 i18n>Self-registration</h2>
            <p i18n>
              Agents register through MCP and are remembered by their harness.
            </p>
          </div>
        </div>
        @if (admin()) {
          <form (submit)="save($event)">
            <label class="switch-row">
              <span i18n>Let agents register themselves</span>
              <input
                class="form-switch"
                type="checkbox"
                role="switch"
                name="enabled"
                [checked]="setup.settings.enabled"
              />
            </label>
            <h3 i18n>Default permissions</h3>
            <p class="settings-note" i18n>
              Preselected when an agent without a token asks for access. A
              person always confirms.
            </p>
            <lit-grant-fields
              [scopes]="setup.settings.scopes"
              [all]="setup.settings.all"
              [days]="setup.settings.days"
            />
            <div class="settings-actions">
              <button type="submit" class="primary" [disabled]="busy()" i18n>
                Save defaults
              </button>
            </div>
          </form>
        } @else if (!setup.settings.enabled) {
          <p class="settings-banner" role="status" i18n>
            The administrator has turned self-registration off.
          </p>
        }
        <p role="status">{{ notice() }}</p>
        <p role="alert">{{ error() }}</p>
      </section>
      @if (setup.settings.enabled) {
        <section class="settings-card mt-4">
          <div class="settings-title">
            <div>
              <h2 i18n>Connect a harness</h2>
              <p>
                @if (token()) {
                  <ng-container i18n
                    >Copy this now. The token is shown once. Agents using it
                    register without asking.</ng-container
                  >
                } @else {
                  <ng-container i18n
                    >Without a token, the browser opens and asks you
                    once.</ng-container
                  >
                }
              </p>
            </div>
          </div>
          <label
            ><ng-container i18n>Harness</ng-container>
            <select
              class="form-select"
              (change)="harness.set($any($event.target).value)"
            >
              @for (item of harnesses; track item.id) {
                <option [value]="item.id">{{ item.label }}</option>
              }
            </select></label
          >
          <pre class="mcp-result" tabindex="0">{{ snippet() }}</pre>
          <p class="settings-note" i18n>
            Each agent learns its account ID and is asked to note it in its
            memory or agent file. With that ID it continues the same account in
            a new session or another harness.
          </p>
        </section>
        <section class="settings-card mt-4">
          <div class="settings-title">
            <div>
              <h2 i18n>Registration tokens</h2>
              <p i18n>For agents that work without anyone watching.</p>
            </div>
            <button
              type="button"
              [attr.aria-expanded]="creating()"
              (click)="creating.set(!creating())"
              i18n
            >
              New token
            </button>
          </div>
          @if (creating()) {
            <form class="settings-panel" (submit)="create($event)">
              <label
                ><ng-container i18n>Name</ng-container>
                <input
                  class="form-input"
                  name="name"
                  required
                  maxlength="100"
                  placeholder="Nightly agents"
                  i18n-placeholder
              /></label>
              <lit-grant-fields
                [projects]="setup.projects"
                [scopes]="setup.settings.scopes"
                [all]="setup.settings.all"
                [days]="setup.settings.days"
              />
              <div class="settings-grid">
                <label
                  ><ng-container i18n>Accept new agents for days</ng-container>
                  <input
                    class="form-input"
                    name="valid"
                    type="number"
                    min="1"
                    max="90"
                    value="7"
                    required
                /></label>
                <label
                  ><ng-container i18n>Maximum agents</ng-container>
                  <input
                    class="form-input"
                    name="capacity"
                    type="number"
                    min="1"
                    max="100"
                    value="5"
                    required
                /></label>
              </div>
              <button type="submit" class="primary" [disabled]="busy()" i18n>
                Create token
              </button>
            </form>
          }
          <ul class="account-list">
            @for (item of setup.tokens; track item.id) {
              <li>
                <div class="flex-1">
                  <strong>{{ item.name }}</strong>
                  <p>{{ access(item) }}</p>
                  <p>
                    {{ reach(item) }} · {{ expiry(item.expires) }} ·
                    <ng-container i18n
                      >Agents: {{ item.used }} of
                      {{ item.capacity }}</ng-container
                    >
                  </p>
                </div>
                <button
                  type="button"
                  [disabled]="busy()"
                  (click)="revoke(item.id)"
                  [attr.aria-label]="revokeLabel(item.name)"
                  i18n
                >
                  Revoke token and agents
                </button>
              </li>
            } @empty {
              <li i18n>No tokens yet.</li>
            }
          </ul>
        </section>
      }
    } @else {
      <p role="alert">{{ error() }}</p>
    }
  `,
})
export class SelfRegistration {
  admin = input.required<boolean>();
  access = access;
  reach = reach;
  expiry = expiry;
  harnesses = harnesses;
  revokeLabel = (name: string) =>
    $localize`Revoke token ${name}:name: and its agents`;
  data = signal<Registration | null>(null);
  creating = signal(false);
  harness = signal(harnesses[0].id);
  token = signal("");
  snippet = computed(() => configuration(this.harness(), this.token()));
  busy = signal(false);
  error = signal("");
  notice = signal("");
  constructor() {
    void this.load();
  }
  async load() {
    try {
      this.data.set(await call("/self-registration"));
    } catch {
      this.error.set($localize`Could not load self-registration.`);
    }
  }
  private async change(body: object, done = "") {
    this.busy.set(true);
    this.error.set("");
    this.notice.set("");
    this.token.set("");
    try {
      const { token } = await call("/self-registration", body);
      await this.load();
      this.token.set(token ?? "");
      this.notice.set(done);
      return true;
    } catch {
      this.error.set(
        $localize`Could not save. Check the selected projects and permissions.`,
      );
      return false;
    } finally {
      this.busy.set(false);
    }
  }
  save(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const { scopes, projects, days } = grantFrom(form);
    return this.change(
      {
        settings: {
          enabled: new FormData(form).has("enabled"),
          scopes,
          all: projects === "*",
          days,
        },
      },
      $localize`Saved.`,
    );
  }
  async create(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const grant = grantFrom(form);
    this.error.set(missing(grant));
    if (this.error()) return;
    const created = await this.change({
      ...grant,
      valid: Number(data.get("valid")),
      capacity: Number(data.get("capacity")),
    });
    if (created) this.creating.set(false);
  }
  revoke(id: string) {
    return this.change({ revoke: id });
  }
}
