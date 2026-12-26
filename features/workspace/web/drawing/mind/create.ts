import { Component, input, output, signal } from "@angular/core";
import {
  structures,
  type Structure,
} from "../../../../../packages/shared/mind";
import { readable } from "./files";
import {
  mapOf,
  previewOf,
  sampleOf,
  structureNames,
  templates,
  type Template,
} from "./names";

/** Starts a mind map: empty, from a template, a text, a file or the project. */
@Component({
  selector: "lit-mind-create",
  template: `
    <ul class="mind-list" aria-label="Templates" i18n-aria-label>
      @for (x of templates; track x.id) {
        <li>
          <button type="button" (click)="template.emit(x)">
            <img alt="" [src]="picture(x)" />
            {{ x.name }}
          </button>
        </li>
      }
    </ul>
    <button type="button" class="soft" (click)="project.emit()" i18n>
      Map of this project
    </button>
    <label class="soft file-button">
      <ng-container i18n>Open a file…</ng-container>
      <input
        #file
        type="file"
        class="sr-only"
        [accept]="accept"
        (change)="opened.emit([...file.files!]); file.value = ''"
      />
    </label>
    <p class="hint" i18n>
      XMind, FreeMind, OPML, Markdown and text files become maps. You can also
      drop them on the board.
    </p>
    <details class="figure-group">
      <summary i18n>From a text</summary>
      <textarea
        #words
        class="form-textarea"
        rows="6"
        aria-label="Lines of the map"
        i18n-aria-label
        placeholder="One topic for each line, indented below its parent"
        i18n-placeholder
      ></textarea>
      <button type="button" class="soft" (click)="text.emit(words.value)" i18n>
        Make a map
      </button>
    </details>
    @if (problem()) {
      <p class="board-problem" role="alert">{{ problem() }}</p>
    }
  `,
})
export class MindCreate {
  problem = input("");
  template = output<Template>();
  project = output();
  opened = output<File[]>();
  text = output<string>();
  templates = templates;
  accept = readable.join();
  private pictures = new Map<string, string>();
  picture(template: Template) {
    let picture = this.pictures.get(template.id);
    if (!picture)
      this.pictures.set(template.id, (picture = previewOf(mapOf(template))));
    return picture;
  }
}
/** Small pictures of all arrangements. */
@Component({
  selector: "lit-structures",
  template: `
    <div
      class="mind-list small"
      role="group"
      aria-label="Arrangement"
      i18n-aria-label
    >
      @for (x of structures; track x) {
        <button
          type="button"
          [title]="names[x]"
          [attr.aria-label]="names[x]"
          [attr.aria-pressed]="value() === x"
          (click)="pick.emit(x)"
        >
          <img alt="" [src]="sample(x)" />
        </button>
      }
    </div>
  `,
})
export class Structures {
  value = input<Structure>();
  pick = output<Structure>();
  structures = structures;
  names = structureNames;
  /** Always the same colors, so another theme does not paint them all again. */
  sample = (structure: Structure) => sampleOf(structure, "meadow");
}
