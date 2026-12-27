import { Component, computed, effect, input, signal } from "@angular/core";

type Side = "file" | "literalo";
type Change = {
  id: string;
  kind: "feature" | "ticket" | "status" | "title" | "criterion" | "question";
  title: string;
  path: string;
  guessed?: boolean;
  file?: {
    diff: { path: string; created: boolean; text: string }[];
    token: string;
    blocked?: "evidence" | "uncommitted" | "unclear";
    blockedBy?: string;
  };
  literalo?: { field: string; before: string; after: string; token: string };
};
type Outcome = { id: string; result: string };
type State = {
  folder: string | null;
  tracked?: boolean;
  changes?: Change[];
  outcomes?: Outcome[];
  problem?: string;
};
const kinds = {
  feature: $localize`New spec`,
  ticket: $localize`New task`,
  status: $localize`Task state`,
  title: $localize`Task text`,
  criterion: $localize`Criterion`,
  question: $localize`Answered question`,
};
const problems: Record<string, string> = {
  absolute: $localize`Type the full path, such as /Users/you/product.`,
  missing: $localize`There is no such folder on the computer that runs Literalo.`,
  repository: $localize`This folder is not a Git repository. Git is what lets you look at changes and take them back.`,
  folder: $localize`The folder is gone or no longer a Git repository. Choose it again.`,
  state: $localize`The file .literalo.json next to the specs cannot be read. Solve the merge conflict in it, or delete it.`,
  project: $localize`The specs in this folder belong to another project.`,
};

/** Brings the records of a project and the specs in a folder together. */
@Component({
  selector: "lit-spec-sync",
  template: `
    <section class="panel spec-sync" aria-labelledby="spec-sync-title">
      <div class="panel-head">
        <div>
          <h2 id="spec-sync-title" i18n>Specification files</h2>
          <p i18n>
            Writes your changes into the specs of a repository, one by one.
            Nothing is committed.
          </p>
        </div>
        @if (state()?.folder && !choosing()) {
          <button
            type="button"
            class="soft"
            [disabled]="busy()"
            (click)="load()"
            i18n
          >
            Check again
          </button>
        }
      </div>
      @if (state(); as now) {
        @if (choosing() || !now.folder) {
          <form (submit)="connect($event, folder.value)">
            <label
              ><ng-container i18n>Project folder</ng-container>
              <input
                #folder
                class="form-input"
                name="folder"
                autocomplete="off"
                spellcheck="false"
                placeholder="/Users/you/product"
                i18n-placeholder
                aria-describedby="spec-sync-hint"
                [value]="now.folder ?? suggested()"
            /></label>
            <p class="hint" id="spec-sync-hint" i18n>
              A Git repository on the computer that runs Literalo. Only its
              specs and decision records are read and written.
            </p>
            <div class="panel-actions">
              @if (now.folder) {
                <button type="button" (click)="choosing.set(false)" i18n>
                  Cancel
                </button>
                <button type="button" (click)="connect($event, '')" i18n>
                  Disconnect
                </button>
              }
              <button type="submit" class="primary" [disabled]="busy()" i18n>
                Connect folder
              </button>
            </div>
          </form>
        } @else {
          <p class="spec-folder">
            <code>{{ now.folder }}</code>
            <button
              type="button"
              class="soft"
              (click)="choosing.set(true)"
              i18n
            >
              Change folder
            </button>
          </p>
          @if (now.changes; as changes) {
            @if (!now.tracked) {
              <p class="settings-banner" i18n>
                These have not been compared before, so Literalo cannot tell
                which side changed. Apply once, also without a choice, to
                remember how they are now.
              </p>
            }
            <ul class="spec-changes">
              @for (change of changes; track change.id) {
                <li>
                  <fieldset>
                    <legend>
                      <span class="badge">{{ kinds[change.kind] }}</span>
                      {{ change.title }}
                    </legend>
                    @if (change.guessed) {
                      <p class="spec-path" i18n>
                        Found by its words. Check that it is the right line.
                      </p>
                    }
                    @if (change.file && change.literalo) {
                      <p i18n>Both sides differ. Choose which one is right.</p>
                    }
                    @if (change.file; as file) {
                      @if (file.blocked) {
                        <p class="spec-blocked">
                          @switch (file.blocked) {
                            @case ("evidence") {
                              <ng-container i18n
                                >Waits for evidence. Add a comment to the ticket
                                that begins with “Evidence:”.</ng-container
                              >
                            }
                            @case ("uncommitted") {
                              <ng-container i18n
                                >Waits, because {{ file.blockedBy }} has
                                uncommitted changes.</ng-container
                              >
                            }
                            @default {
                              <ng-container i18n
                                >The place in the file is not clear. Change it
                                by hand.</ng-container
                              >
                            }
                          }
                        </p>
                      } @else {
                        <label class="option-chip"
                          ><input
                            class="form-checkbox"
                            type="checkbox"
                            [checked]="chosen()[change.id] === 'file'"
                            (change)="choose(change.id, 'file')"
                          /><ng-container i18n
                            >Write to the file</ng-container
                          ></label
                        >
                      }
                      @for (part of file.diff; track part.path) {
                        <figure class="spec-diff">
                          <figcaption>
                            {{ part.path }}
                            @if (part.created) {
                              <span class="badge" i18n>New file</span>
                            }
                          </figcaption>
                          <pre
                            tabindex="0"
                          >@for (line of part.text.split("\\n"); track $index) {<span [class.added]="line[0] === '+'" [class.removed]="line[0] === '-'">{{ line }}
</span>}</pre>
                        </figure>
                      }
                    }
                    @if (change.literalo; as record) {
                      <label class="option-chip"
                        ><input
                          class="form-checkbox"
                          type="checkbox"
                          [checked]="chosen()[change.id] === 'literalo'"
                          (change)="choose(change.id, 'literalo')"
                        /><ng-container i18n
                          >Change it in Literalo</ng-container
                        ></label
                      >
                      <figure class="spec-diff">
                        <figcaption>{{ record.field }}</figcaption>
                        <pre
                          tabindex="0"
                        ><span class="removed">- {{ record.before }}
</span><span class="added">+ {{ record.after }}
</span></pre>
                      </figure>
                    }
                  </fieldset>
                </li>
              } @empty {
                <li class="hint" i18n>The specs and Literalo say the same.</li>
              }
            </ul>
            @if (changes.length || !now.tracked) {
              <div class="panel-actions">
                @if (free().length) {
                  <button type="button" (click)="chooseAll()" i18n>
                    Select all that are clear
                  </button>
                }
                <button
                  type="button"
                  class="primary"
                  [disabled]="busy() || (now.tracked && !count())"
                  (click)="apply()"
                >
                  @if (count()) {
                    <ng-container i18n
                      >Apply selected: {{ count() }}</ng-container
                    >
                  } @else {
                    <ng-container i18n>Remember the current state</ng-container>
                  }
                </button>
              </div>
            }
          }
        }
      }
      <p role="alert">{{ problem() }}</p>
      <p role="status">{{ notice() }}</p>
    </section>
  `,
})
export class SpecSync {
  project = input.required<string>();
  /** Lines of the field Locations. A path among them is suggested. */
  locations = input("");
  suggested = computed(
    () =>
      this.locations()
        .split("\n")
        .map((line) => line.trim())
        .find((line) => /^(\/|~\/|[A-Za-z]:\\)/.test(line)) ?? "",
  );
  state = signal<State | null>(null);
  choosing = signal(false);
  busy = signal(false);
  problem = signal("");
  notice = signal("");
  chosen = signal<Record<string, Side>>({});
  count = computed(() => Object.keys(this.chosen()).length);
  /** Changes with one side that can be written. */
  free = computed(() =>
    (this.state()?.changes ?? []).flatMap(({ id, file, literalo }) =>
      file && !literalo && !file.blocked
        ? [{ id, side: "file" as Side }]
        : literalo && !file
          ? [{ id, side: "literalo" as Side }]
          : [],
    ),
  );
  kinds = kinds;
  constructor() {
    effect(() => {
      this.project();
      this.state.set(null);
      this.choosing.set(false);
      this.notice.set("");
      void this.load();
    });
  }
  load() {
    return this.ask("GET");
  }
  connect(event: Event, folder: string) {
    event.preventDefault();
    this.notice.set("");
    return this.ask("PUT", { folder });
  }
  choose(id: string, side: Side) {
    this.chosen.update(({ [id]: old, ...rest }) =>
      old === side ? rest : { ...rest, [id]: side },
    );
  }
  chooseAll() {
    this.chosen.set(
      Object.fromEntries(this.free().map(({ id, side }) => [id, side])),
    );
  }
  async apply() {
    const chosen = this.chosen();
    const changes = (this.state()?.changes ?? []).flatMap((change) => {
      const side = chosen[change.id];
      const token = side && change[side]?.token;
      return token ? [{ id: change.id, side, token }] : [];
    });
    this.notice.set("");
    if (!(await this.ask("POST", { changes }))) return;
    const outcomes = this.state()?.outcomes ?? [];
    const done = outcomes.filter(({ result }) => result === "done").length;
    const left = outcomes.length - done;
    this.notice.set(
      left
        ? $localize`Applied: ${done}. Not applied: ${left}, because something changed in the meantime. Look at them again.`
        : outcomes.length
          ? $localize`Applied: ${done}. Look at the changes in Git before you commit them.`
          : $localize`The current state is remembered.`,
    );
  }
  private async ask(method: string, body?: object) {
    const project = this.project();
    this.busy.set(true);
    this.problem.set("");
    try {
      const response = await fetch("/plugins/specs/" + project, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
      });
      // Another project was opened in the meantime.
      if (project !== this.project()) return false;
      const answer: State = await response.json();
      if (answer.problem) {
        this.problem.set(problems[answer.problem] ?? answer.problem);
        // A folder that was refused leaves the page as it was.
        if (method === "GET") this.state.set({ folder: answer.folder ?? null });
        return false;
      }
      this.state.set(answer);
      this.chosen.set({});
      this.choosing.set(false);
      return true;
    } catch {
      this.problem.set($localize`Could not compare the specs. Try again.`);
      return false;
    } finally {
      if (project === this.project()) this.busy.set(false);
    }
  }
}
