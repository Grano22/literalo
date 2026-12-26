import { Component, computed, effect, input, signal } from "@angular/core";
import { call, expiry, GrantFields, grantFrom, missing } from "./grant";
import type { Registration } from "./registration";

@Component({
  selector: "lit-agent-approval",
  imports: [GrantFields],
  template: `
    <main class="account-page">
      <article class="account-panel">
        <strong>◩ Literalo</strong>
        @if (!query()) {
          <h1 i18n>Registration is off</h1>
          <p i18n>
            An agent asked for access. The administrator can turn on
            self-registration in Settings.
          </p>
          <a href="/" i18n>Back to workspace</a>
        } @else if (data(); as setup) {
          <h1 i18n>Let this agent in?</h1>
          <p i18n>
            The agent {{ setup.asking?.name }} wants to work in the workspace of
            {{ user() }}. Approve only if you just connected it. The answer goes
            to {{ destination() }}.
          </p>
          <form (submit)="approve($event)">
            @if (setup.accounts.length) {
              <label
                ><ng-container i18n>Account</ng-container>
                <select
                  class="form-select"
                  (change)="account.set($any($event.target).value)"
                >
                  <option value="new" i18n>New account</option>
                  @for (item of setup.accounts; track item.id) {
                    <option
                      [value]="item.id"
                      [selected]="item.id === account()"
                    >
                      {{ item.name }} · {{ expiry(item.expires) }}
                    </option>
                  }
                </select></label
              >
            }
            @if (continued(); as item) {
              <p class="settings-note" i18n>
                The agent continues as {{ item.name }}. Whatever uses this
                account now is signed out.
              </p>
            } @else {
              <label
                ><ng-container i18n>Name</ng-container>
                <input
                  class="form-input"
                  name="name"
                  required
                  maxlength="100"
                  [value]="setup.asking?.name"
              /></label>
            }
            <lit-grant-fields
              [projects]="setup.projects"
              [scopes]="continued()?.scopes ?? setup.settings.scopes"
              [all]="
                continued() ? continued()!.projects === '*' : setup.settings.all
              "
              [selected]="continued()?.projects ?? []"
              [days]="continued()?.days ?? setup.settings.days"
            />
            <button type="submit" class="primary" [disabled]="busy()" i18n>
              Approve
            </button>
            <button
              type="button"
              [disabled]="busy()"
              (click)="answer(false)"
              i18n
            >
              Refuse
            </button>
          </form>
        }
        <p role="alert">{{ error() }}</p>
      </article>
    </main>
  `,
})
export class AgentApproval {
  /** The signed request. Empty when registration is off. */
  query = input.required<string>();
  user = input.required<string>();
  private params = computed(() => new URLSearchParams(this.query()));
  destination = computed(() => {
    try {
      const { protocol, host } = new URL(this.params().get("redirect_uri")!);
      return protocol.startsWith("http") ? host : protocol + "//" + host;
    } catch {
      return "";
    }
  });
  expiry = expiry;
  data = signal<Registration | null>(null);
  /** Continuing keeps one author when a harness lost its sign-in. */
  account = signal("new");
  continued = computed(() =>
    this.data()?.accounts.find(({ id }) => id === this.account()),
  );
  busy = signal(false);
  error = signal("");
  constructor() {
    effect(() => {
      if (this.query()) void this.load(this.params().get("client_id") ?? "");
    });
  }
  private async load(client: string) {
    try {
      const data: Registration = await call(
        "/self-registration?client=" + encodeURIComponent(client),
      );
      this.account.set(data.previous ?? "new");
      this.data.set(data);
    } catch {
      this.error.set(
        $localize`This request is no longer valid. Connect the agent again.`,
      );
    }
  }
  async approve(event: SubmitEvent) {
    event.preventDefault();
    const grant = grantFrom(event.currentTarget as HTMLFormElement);
    this.error.set(missing(grant));
    if (this.error()) return;
    this.busy.set(true);
    try {
      await call("/self-registration", {
        ...grant,
        name: this.continued()?.name ?? grant.name,
        account: this.account(),
        client: this.params().get("client_id"),
      });
    } catch {
      this.error.set(
        $localize`Could not save. Check the selected projects and permissions.`,
      );
      this.busy.set(false);
      return;
    }
    await this.answer(true);
  }
  async answer(accept: boolean) {
    this.busy.set(true);
    try {
      const { url } = await call("/api/auth/oauth2/consent", {
        accept,
        oauth_query: this.query(),
      });
      location.assign(url);
    } catch {
      this.error.set(
        $localize`This request is no longer valid. Connect the agent again.`,
      );
      this.busy.set(false);
    }
  }
}
