import { Component, input, output } from "@angular/core";
import { diagramGroups, type Item } from "../../../../packages/shared";
import { label } from "../labels";

/** What kind of diagram it is. Custom ones bring their own name. */
export const diagramName = (data: Item["data"]) =>
  (data["Diagram type"] === "Custom" && data["Custom type"]) ||
  label(data["Diagram type"] ?? "");

/** Chooses the type of a diagram, or that an asset is none. */
@Component({
  selector: "lit-diagram-fields",
  template: `
    <label
      >{{ label("Diagram type") }}
      <select
        class="form-select"
        [attr.aria-label]="label('Diagram type')"
        (change)="set('Diagram type', $any($event.target).value)"
      >
        @if (optional()) {
          <option value="" [selected]="!data()['Diagram type']" i18n>
            Not a diagram
          </option>
        }
        @for (group of groups; track group[0]) {
          <optgroup [label]="label(group[0])">
            @for (type of group[1]; track type) {
              <option
                [value]="type"
                [selected]="type === data()['Diagram type']"
              >
                {{ label(type) }}
              </option>
            }
          </optgroup>
        }
      </select>
    </label>
    @if (data()["Diagram type"] === "Custom") {
      <label
        >{{ label("Custom type") }}
        <input
          #name
          class="form-input"
          maxlength="200"
          placeholder="e.g. Event storming"
          i18n-placeholder
          [value]="data()['Custom type'] ?? ''"
          (input)="live() && set('Custom type', name.value.trim())"
          (change)="set('Custom type', name.value.trim())"
        />
      </label>
    }
  `,
})
export class DiagramFields {
  label = label;
  groups = Object.entries(diagramGroups);
  data = input.required<Item["data"]>();
  optional = input(false);
  /** Reports while typing, for forms that are saved by a button. */
  live = input(false);
  /** Receives all data with the new values. */
  changed = output<Item["data"]>();
  set(field: string, value: string) {
    const data = { ...this.data(), [field]: value };
    if (!value) delete data[field];
    if (data["Diagram type"] !== "Custom") delete data["Custom type"];
    this.changed.emit(data);
  }
}
