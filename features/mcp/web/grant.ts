import { Component, input } from "@angular/core";

export type Grant = {
  name: string;
  scopes: string[];
  projects: string[] | "*";
  days: number;
};
export type Project = { id: string; title: string };
export const kinds: Record<string, string> = {
  Project: $localize`Project`,
  Feature: $localize`Feature`,
  Ticket: $localize`Ticket`,
  Discussion: $localize`Discussion`,
  Asset: $localize`Asset`,
  Comment: $localize`Comment`,
};
const actions: Record<string, string> = {
  read: $localize`read`,
  write: $localize`write`,
  delete: $localize`delete`,
};
export const date = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString();
export const expiry = (seconds: number) =>
  seconds === 0
    ? $localize`Revoked`
    : seconds * 1000 < Date.now()
      ? $localize`Expired`
      : $localize`Expires ${date(seconds)}:date:`;
export const access = (grant: Grant) =>
  grant.scopes
    .map((scope) => {
      const [kind, action] = scope.split(":");
      return `${kinds[kind] ?? kind} ${actions[action] ?? action}`;
    })
    .join(", ");
export const reach = ({ projects }: Grant) =>
  projects === "*"
    ? $localize`All projects`
    : $localize`Selected projects: ${projects.length}:count:`;

/** Reads what the fields below contribute to their form. */
export function grantFrom(form: HTMLFormElement): Grant {
  const data = new FormData(form);
  const projects = data.getAll("project").map(String);
  return {
    name: String(data.get("name") ?? ""),
    projects: projects.includes("*") ? "*" : projects,
    scopes: data.getAll("scope").map(String),
    days: Number(data.get("days")),
  };
}
/** Explains a missing choice before the server refuses it. */
export const missing = ({ projects, scopes }: Grant) =>
  !projects.length
    ? $localize`Choose at least one project, or all projects.`
    : !scopes.length
      ? $localize`Choose at least one permission.`
      : "";
export async function call(path: string, body?: object) {
  const response = await fetch(
    path,
    body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  if (!response.ok) throw Error("Request failed");
  return response.json();
}

@Component({
  selector: "lit-grant-fields",
  template: `
    <fieldset>
      <legend i18n>Project access</legend>
      <div class="mt-2 grid gap-2">
        <label class="option-chip"
          ><input
            class="form-checkbox"
            type="checkbox"
            name="project"
            value="*"
            [checked]="all()"
          /><ng-container i18n
            >All projects, including future projects</ng-container
          ></label
        >
        @for (project of projects(); track project.id) {
          <label class="option-chip"
            ><input
              class="form-checkbox"
              type="checkbox"
              name="project"
              [value]="project.id"
              [checked]="selected().includes(project.id)"
            />{{ project.title }}</label
          >
        }
      </div>
    </fieldset>
    <fieldset class="mt-4">
      <legend i18n>Permissions</legend>
      <div class="mt-2 grid gap-2">
        @for (kind of kindNames; track kind) {
          <div class="permission-row">
            <span>{{ labels[kind] }}</span>
            @for (action of actions; track action.id) {
              <label class="option-chip"
                ><input
                  class="form-checkbox"
                  type="checkbox"
                  name="scope"
                  [value]="kind + ':' + action.id"
                  [checked]="scopes().includes(kind + ':' + action.id)"
                  [attr.aria-label]="labels[kind] + ' ' + action.label"
                />{{ action.label }}</label
              >
            }
          </div>
        }
        <label class="option-chip danger"
          ><input
            class="form-checkbox"
            type="checkbox"
            name="scope"
            value="Project:delete"
            [checked]="scopes().includes('Project:delete')"
          /><ng-container i18n
            >Delete projects with everything in them</ng-container
          ></label
        >
        <label class="option-chip danger"
          ><input
            class="form-checkbox"
            type="checkbox"
            name="scope"
            value="Files:write"
            [checked]="scopes().includes('Files:write')"
          /><ng-container i18n
            >Read and write files in connected project folders</ng-container
          ></label
        >
      </div>
    </fieldset>
    <label class="mt-4 block"
      ><ng-container i18n>Access expires after days</ng-container>
      <input
        class="form-input"
        name="days"
        type="number"
        min="1"
        max="90"
        [value]="days()"
        required
    /></label>
  `,
})
export class GrantFields {
  projects = input<Project[]>([]);
  scopes = input<string[]>([]);
  /** Project IDs to preselect. */
  selected = input<string[] | "*">([]);
  all = input(false);
  days = input(30);
  labels = kinds;
  kindNames = Object.keys(kinds);
  actions = [
    { id: "read", label: $localize`Read` },
    { id: "write", label: $localize`Write` },
  ];
}
