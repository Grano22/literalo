import { Component, signal } from "@angular/core";

type Management = {
  accounts: {
    id: string;
    name: string;
    expires: number;
    scopes: string[];
    projects: string[] | "*";
  }[];
  projects: { id: string; title: string }[];
  kinds: string[];
};

@Component({
  selector: "lit-service-accounts",
  template: `
    <section class="settings-card">
      <div class="settings-title">
        <div>
          <h2 i18n>Service accounts</h2>
          <p i18n>Let assistants work in your workspace through MCP.</p>
        </div>
      </div>
      @if (data(); as setup) {
        <p>
          <ng-container i18n>MCP endpoint</ng-container>&ngsp;
          <code>{{ endpoint }}</code>
        </p>
        <form (submit)="issue($event)">
          <label
            ><ng-container i18n>Name</ng-container>
            <input
              class="form-input"
              name="name"
              required
              maxlength="100"
              placeholder="Ticket assistant"
              i18n-placeholder
          /></label>
          <fieldset class="mt-4">
            <legend i18n>Project access</legend>
            <div class="mt-2 grid gap-2">
              <label class="option-chip"
                ><input
                  class="form-checkbox"
                  type="checkbox"
                  name="project"
                  value="*"
                /><ng-container i18n
                  >All projects, including future projects</ng-container
                ></label
              >
              @for (project of setup.projects; track project.id) {
                <label class="option-chip"
                  ><input
                    class="form-checkbox"
                    type="checkbox"
                    name="project"
                    [value]="project.id"
                  />{{ project.title }}</label
                >
              }
            </div>
          </fieldset>
          <fieldset class="mt-4">
            <legend i18n>Permissions</legend>
            <div class="mt-2 grid gap-2">
              @for (kind of setup.kinds; track kind) {
                <div class="permission-row">
                  <span>{{ kinds[kind] ?? kind }}</span>
                  @for (access of accesses; track access.id) {
                    <label class="option-chip"
                      ><input
                        class="form-checkbox"
                        type="checkbox"
                        name="scope"
                        [value]="kind + ':' + access.id"
                        [attr.aria-label]="
                          (kinds[kind] ?? kind) + ' ' + access.label
                        "
                      />{{ access.label }}</label
                    >
                  }
                </div>
              }
            </div>
          </fieldset>
          <label
            ><ng-container i18n>Expires in days</ng-container>
            <input
              class="form-input"
              name="days"
              type="number"
              min="1"
              max="90"
              value="30"
              required
          /></label>
          <button type="submit" class="primary" [disabled]="busy()" i18n>
            Create service account
          </button>
        </form>
        @if (token()) {
          <label
            ><ng-container i18n
              >Copy this token now. It is shown once.</ng-container
            >
            <input
              class="form-input"
              readonly
              [value]="token()"
              (focus)="$any($event.target).select()"
            />
          </label>
        }
        @for (account of setup.accounts; track account.id) {
          <div class="asset-row">
            <div class="flex-1">
              <strong>{{ account.name }}</strong>
              <p>{{ account.scopes.join(", ") }}</p>
              <small>
                @if (account.projects === "*") {
                  <ng-container i18n>All projects</ng-container>
                } @else {
                  <ng-container i18n
                    >Selected projects:
                    {{ account.projects.length }}</ng-container
                  >
                }
                ·
                <ng-container i18n
                  >Expires {{ expiry(account.expires) }}</ng-container
                ></small
              >
            </div>
            <button
              type="button"
              [disabled]="busy()"
              (click)="revoke(account.id)"
              i18n
            >
              Revoke
            </button>
          </div>
        }
      }
      <p role="alert">{{ error() }}</p>
    </section>
  `,
})
export class ServiceAccounts {
  accesses = [
    { id: "read", label: $localize`Read` },
    { id: "write", label: $localize`Write` },
  ];
  kinds: Record<string, string> = {
    Project: $localize`Project`,
    Feature: $localize`Feature`,
    Ticket: $localize`Ticket`,
    Discussion: $localize`Discussion`,
    Comment: $localize`Comment`,
  };
  endpoint = location.origin + "/mcp";
  data = signal<Management | null>(null);
  token = signal("");
  busy = signal(false);
  error = signal("");
  constructor() {
    void this.load();
  }
  expiry(seconds: number) {
    return new Date(seconds * 1000).toLocaleDateString();
  }
  async load() {
    try {
      const response = await fetch("/service-accounts");
      if (!response.ok) throw Error();
      this.data.set(await response.json());
    } catch {
      this.error.set($localize`Could not load service accounts.`);
    }
  }
  async issue(event: SubmitEvent) {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const projects = data.getAll("project");
    await this.change({
      name: data.get("name"),
      projects: projects.includes("*") ? "*" : projects,
      scopes: data.getAll("scope"),
      days: Number(data.get("days")),
    });
  }
  revoke(id: string) {
    return this.change({ revoke: id });
  }
  private async change(body: object) {
    this.busy.set(true);
    this.error.set("");
    this.token.set("");
    try {
      const response = await fetch("/service-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw Error();
      this.token.set((await response.json()).token ?? "");
      await this.load();
    } catch {
      this.error.set(
        $localize`Could not save. Check the selected projects and permissions.`,
      );
    } finally {
      this.busy.set(false);
    }
  }
}
