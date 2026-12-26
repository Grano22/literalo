import { Component, computed, signal } from "@angular/core";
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
import { McpTester } from "./tester";

type Service = Grant & {
  id: string;
  owner: string;
  expires: number;
  agent: boolean;
  seen: number | null;
};
type Person = {
  id: string;
  name: string;
  email: string;
  verified: boolean;
  /** Has not chosen a password yet. */
  invited: boolean;
  admin: boolean;
  self: boolean;
};

@Component({
  selector: "lit-accounts",
  imports: [GrantFields, McpTester],
  template: `
    <section class="settings-card">
      <div class="settings-title">
        <div>
          <h2 i18n>Accounts</h2>
          <p i18n>People, service accounts and registered agents.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          @if (canActAs()) {
            <button
              type="button"
              [attr.aria-expanded]="creating() === 'person'"
              (click)="toggle('person')"
              i18n
            >
              New account
            </button>
          }
          <button
            type="button"
            [attr.aria-expanded]="creating() === 'service'"
            (click)="toggle('service')"
            i18n
          >
            New service account
          </button>
        </div>
      </div>
      @if (creating() === "person") {
        <form class="settings-panel" (submit)="invite($event)">
          <p class="settings-note" i18n>
            For a person with their own workspace. They choose a password with a
            link that you send them.
          </p>
          <div class="settings-grid">
            <label
              ><ng-container i18n>Name</ng-container>
              <input
                class="form-input"
                name="name"
                required
                maxlength="100"
                autocomplete="off"
                placeholder="Ada Lovelace"
                i18n-placeholder
            /></label>
            <label
              ><ng-container i18n>Email</ng-container>
              <input
                class="form-input"
                name="email"
                type="email"
                required
                maxlength="254"
                autocomplete="off"
                placeholder="ada@example.com"
                i18n-placeholder
            /></label>
          </div>
          <button type="submit" class="primary mt-4" [disabled]="busy()" i18n>
            Create account
          </button>
        </form>
      }
      @if (creating() === "service") {
        <form class="settings-panel" (submit)="create($event)">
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
          <lit-grant-fields [projects]="projects()" />
          <button type="submit" class="primary" [disabled]="busy()" i18n>
            Create service account
          </button>
        </form>
      }
      @if (token()) {
        <label class="settings-panel"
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
      @if (link()) {
        <label class="settings-panel"
          ><ng-container i18n
            >Send this link to the person. It works once, for 3 days, and is
            shown only now.</ng-container
          >
          <input
            class="form-input"
            readonly
            [value]="link()"
            (focus)="$any($event.target).select()"
          />
        </label>
      }
      <p role="alert">{{ error() }}</p>
      <label
        ><ng-container i18n>Search accounts</ng-container>
        <input
          class="form-input"
          type="search"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
      /></label>
      <ul class="account-list">
        @for (person of shownPeople(); track person.id) {
          <li>
            <span
              class="avatar account-mark person"
              role="img"
              aria-label="User account"
              i18n-aria-label
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path
                  d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21a7.5 7.5 0 0 1 15 0"
                />
              </svg>
            </span>
            <div class="flex-1">
              <strong>{{ person.name }}</strong>
              <span class="badge">
                @if (person.admin) {
                  <ng-container i18n>Administrator</ng-container>
                } @else {
                  <ng-container i18n>Member</ng-container>
                }
              </span>
              <p>
                {{ person.email }}
                @if (!person.verified) {
                  · <ng-container i18n>Email not verified</ng-container>
                } @else if (person.invited && !person.admin) {
                  ·
                  <ng-container i18n
                    >Has not chosen a password yet</ng-container
                  >
                }
              </p>
            </div>
            @if (
              canActAs() && person.verified && person.invited && !person.admin
            ) {
              <button
                type="button"
                [disabled]="busy()"
                (click)="send({ renew: person.id })"
                [attr.aria-label]="labels.link(person.name)"
                i18n
              >
                New link
              </button>
            }
            @if (canActAs() && person.verified && !person.admin) {
              <button
                type="button"
                [disabled]="busy()"
                (click)="actAs(person.id)"
                [attr.aria-label]="labels.actAs(person.name)"
                i18n
              >
                Act as
              </button>
            }
          </li>
        }
        @for (account of shownServices(); track account.id) {
          <li>
            <span
              class="avatar account-mark"
              role="img"
              aria-label="Service account"
              i18n-aria-label
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              >
                <path d="M5 9h14v10H5zM12 9V5M9 14h.01M15 14h.01" />
              </svg>
            </span>
            <div class="flex-1">
              <strong>{{ account.name }}</strong>
              <span class="badge">
                @if (account.agent) {
                  <ng-container i18n>Agent</ng-container>
                } @else {
                  <ng-container i18n>Service account</ng-container>
                }
              </span>
              <p>{{ access(account) }}</p>
              <p>
                <ng-container i18n>Account ID</ng-container>&ngsp;<code>{{
                  account.id
                }}</code>
              </p>
              <p>
                {{ reach(account) }} · {{ expiry(account.expires) }} ·
                @if (account.seen) {
                  <ng-container i18n
                    >Last seen {{ moment(account.seen) }}</ng-container
                  >
                } @else {
                  <ng-container i18n>Not used yet</ng-container>
                }
                @if (canActAs()) {
                  ·
                  <ng-container i18n
                    >Works for {{ owner(account.owner) }}</ng-container
                  >
                }
              </p>
            </div>
            @if (live(account)) {
              <button
                type="button"
                (click)="testing.set(account)"
                [attr.aria-label]="labels.test(account.name)"
                i18n
              >
                Test MCP
              </button>
              <button
                type="button"
                [disabled]="busy()"
                (click)="change({ revoke: account.id })"
                [attr.aria-label]="labels.revoke(account.name)"
                i18n
              >
                Revoke
              </button>
            }
            @if (own(account)) {
              <button
                type="button"
                [disabled]="busy()"
                (click)="change({ renew: account.id })"
                [attr.aria-label]="labels.renew(account.name)"
                title="Signs in the same account again. The previous sign-in stops working."
                i18n-title
                i18n
              >
                New token
              </button>
            }
          </li>
        }
      </ul>
      @if (inactive()) {
        <button
          type="button"
          class="mt-4"
          [attr.aria-pressed]="all()"
          (click)="all.set(!all())"
          i18n
        >
          Show revoked and expired accounts ({{ inactive() }})
        </button>
      }
      @if (testing(); as test) {
        <lit-mcp-tester [account]="test.id" [name]="test.name" />
      }
    </section>
  `,
})
export class Accounts {
  access = access;
  reach = reach;
  expiry = expiry;
  labels = {
    link: (name: string) => $localize`New link for ${name}:name:`,
    actAs: (name: string) => $localize`Act as ${name}:name:`,
    test: (name: string) => $localize`Test MCP as ${name}:name:`,
    revoke: (name: string) => $localize`Revoke ${name}:name:`,
    renew: (name: string) => $localize`New token for ${name}:name:`,
  };
  people = signal<Person[]>([]);
  services = signal<Service[]>([]);
  projects = signal<Project[]>([]);
  creating = signal<"person" | "service" | "">("");
  link = signal("");
  /** Inactive accounts stay, because records name them as authors. */
  all = signal(false);
  query = signal("");
  token = signal("");
  busy = signal(false);
  error = signal("");
  testing = signal<Service | null>(null);
  canActAs = computed(() =>
    this.people().some((person) => person.self && person.admin),
  );
  shownPeople = computed(() =>
    this.people().filter((person) => this.matches(person.name, person.email)),
  );
  shownServices = computed(() =>
    this.services().filter(
      (account) =>
        (this.all() || this.live(account)) &&
        this.matches(account.name, account.id, this.owner(account.owner)),
    ),
  );
  inactive = computed(
    () => this.services().filter((account) => !this.live(account)).length,
  );
  constructor() {
    void this.load();
  }
  private matches(...values: string[]) {
    const query = this.query().trim().toLowerCase();
    return values.some((value) => value.toLowerCase().includes(query));
  }
  owner(id: string) {
    return this.people().find((person) => person.id === id)?.name ?? "";
  }
  own(account: Service) {
    return this.people().some(({ id, self }) => self && id === account.owner);
  }
  live(account: Service) {
    return account.expires * 1000 > Date.now();
  }
  moment(seconds: number) {
    return new Date(seconds * 1000).toLocaleString();
  }
  async load() {
    try {
      const [people, services] = await Promise.all([
        call("/people"),
        call("/service-accounts"),
      ]);
      this.people.set(people);
      this.services.set(services.accounts);
      this.projects.set(services.projects);
    } catch {
      this.error.set($localize`Could not load accounts.`);
    }
  }
  async create(event: SubmitEvent) {
    event.preventDefault();
    const grant = grantFrom(event.currentTarget as HTMLFormElement);
    this.error.set(missing(grant));
    if (this.error()) return;
    await this.change(grant);
    if (this.token()) this.creating.set("");
  }
  toggle(form: "person" | "service") {
    this.creating.set(this.creating() === form ? "" : form);
    this.token.set("");
    this.link.set("");
    this.error.set("");
  }
  invite(event: SubmitEvent) {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    return this.send(Object.fromEntries(data));
  }
  async send(body: object) {
    this.busy.set(true);
    this.error.set("");
    this.link.set("");
    try {
      const response = await fetch("/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        this.link.set((await response.json()).link);
        this.creating.set("");
        await this.load();
      } else
        this.error.set(
          response.status === 409
            ? $localize`An account with this email already exists.`
            : $localize`Could not create the account. Check the name and email.`,
        );
    } catch {
      this.error.set($localize`Could not reach Literalo. Try again.`);
    } finally {
      this.busy.set(false);
    }
  }
  async actAs(user: string) {
    this.busy.set(true);
    try {
      await call("/impersonate", { user });
      location.assign("/");
    } catch {
      this.error.set($localize`Could not switch to this account.`);
      this.busy.set(false);
    }
  }
  async change(body: object) {
    this.busy.set(true);
    this.error.set("");
    this.token.set("");
    this.testing.set(null);
    try {
      this.token.set((await call("/service-accounts", body)).token ?? "");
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
