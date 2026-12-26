import { Component, input, output } from "@angular/core";

export type Crumb = { label: string; path: string };

/** The levels above a page. The last one is the page itself. */
@Component({
  selector: "lit-breadcrumbs",
  template: `
    <nav class="breadcrumbs" aria-label="Breadcrumb" i18n-aria-label>
      <ol>
        @for (crumb of items(); track crumb.path) {
          <li>
            <a
              [href]="crumb.path"
              [attr.aria-current]="$last ? 'page' : null"
              (click)="follow($event, crumb.path)"
              >{{ crumb.label }}</a
            >
          </li>
        }
      </ol>
    </nav>
  `,
})
export class Breadcrumbs {
  items = input.required<Crumb[]>();
  go = output<string>();
  follow(event: MouseEvent, path: string) {
    // The browser opens new tabs and windows by itself.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.go.emit(path);
  }
}
