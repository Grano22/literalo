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
    <details class="mt-4" (toggle)="load()">
      <summary i18n>Service accounts</summary>
      @if (data(); as setup) {
        <p>
          MCP endpoint <code>{{ endpoint }}</code>
        </p>
        <form (submit)="issue($event)">
          <label
            >Name
            <input
              class="form-input"
              name="name"
              required
              maxlength="100"
              placeholder="Ticket assistant"
          /></label>
          <fieldset>
            <legend>Project access</legend>
            <label
              ><input type="checkbox" name="project" value="*" /> All projects,
              including future projects</label
            >
            @for (project of setup.projects; track project.id) {
              <label
                ><input type="checkbox" name="project" [value]="project.id" />
                {{ project.title }}</label
              >
            }
          </fieldset>
          <fieldset>
            <legend>Permissions</legend>
            @for (kind of setup.kinds; track kind) {
              <div class="grid grid-cols-2 gap-2">
                <label
                  ><input
                    type="checkbox"
                    name="scope"
                    [value]="kind + ':read'"
                  />
                  {{ kind }} read</label
                >
                <label
                  ><input
                    type="checkbox"
                    name="scope"
                    [value]="kind + ':write'"
                  />
                  {{ kind }} write</label
                >
              </div>
            }
          </fieldset>
          <label
            >Expires in days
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
            >Copy this token now. It is shown once.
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
              <small
                >{{
                  account.projects === "*"
                    ? "All projects"
                    : account.projects.length + " selected projects"
                }}
                · {{ expiry(account.expires) }}</small
              >
            </div>
            <button
              type="button"
              [disabled]="busy()"
              (click)="revoke(account.id)"
            >
              Revoke
            </button>
          </div>
        }
      }
      <p role="alert">{{ error() }}</p>
    </details>
  `,
})
export class ServiceAccounts {
  endpoint = location.origin + "/mcp";
  data = signal<Management | null>(null);
  token = signal("");
  busy = signal(false);
  error = signal("");
  expiry(seconds: number) {
    return new Date(seconds * 1000).toLocaleDateString();
  }
  async load() {
    try {
      const response = await fetch("/service-accounts");
      if (!response.ok) throw Error();
      this.data.set(await response.json());
    } catch {
      this.error.set("Could not load service accounts.");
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
        "Could not save. Check the selected projects and permissions.",
      );
    } finally {
      this.busy.set(false);
    }
  }
}
