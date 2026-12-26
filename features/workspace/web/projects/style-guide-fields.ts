import { Component, input } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { label, spoken } from "../labels";
import type { StyleGuideForm } from "./style-guide";

@Component({
  selector: "lit-style-guide-fields",
  imports: [FormField],
  template: `
    <fieldset class="guide">
      <legend i18n>Style guide</legend>
      @for (row of guide().fields; track row; let i = $index) {
        @let type = row.type().value();
        <div
          class="guide-row"
          role="group"
          [attr.aria-label]="spoken.styleEntry(i + 1)"
        >
          <select
            class="form-select"
            aria-label="Entry type"
            i18n-aria-label
            [formField]="row.type"
          >
            @for (option of guide().types; track option) {
              <option [value]="option" [disabled]="guide().taken(option, i)">
                <svg
                  aria-hidden="true"
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                >
                  <path
                    [attr.d]="
                      option === 'Text font'
                        ? 'M4 7V4h16v3 M12 4v16 M8 20h8'
                        : 'M12 2C10 6 5 10 5 14a7 7 0 0 0 14 0c0-4-5-8-7-12z M9 14q0 3 3 3'
                    "
                  /></svg
                >{{ label(option) }}
              </option>
            }
          </select>
          <button
            type="button"
            class="remove-style"
            [attr.aria-label]="spoken.remove(label(type))"
            (click)="guide().remove(i)"
          >
            ×
          </button>
          @if (type === "Text font") {
            <div class="font-fields">
              <label
                ><ng-container i18n>Name</ng-container>&ngsp;
                <span class="required" aria-hidden="true">*</span>
                <input
                  class="form-input"
                  placeholder="e.g. Inter"
                  i18n-placeholder
                  [formField]="row.name"
                />
              </label>
              <label
                ><ng-container i18n>Source</ng-container>&ngsp;
                <span class="required" aria-hidden="true">*</span>
                <input
                  class="form-input"
                  placeholder="Font URL or local path"
                  i18n-placeholder
                  [formField]="row.source"
                />
              </label>
              @if (
                (row.name().touched() && row.name().invalid()) ||
                (row.source().touched() && row.source().invalid())
              ) {
                <span class="col-span-full" role="alert" i18n
                  >Enter the font name and source.</span
                >
              }
            </div>
          } @else {
            <div class="color-fields">
              <input
                type="color"
                [attr.aria-label]="spoken.picker(label(type))"
                [value]="row.color().valid() ? row.color().value() : '#000000'"
                #picker
                (input)="row.color().value.set(picker.value)"
              />
              <input
                class="form-input"
                [attr.aria-label]="spoken.hex(label(type))"
                [formField]="row.color"
                placeholder="#086658"
                autocomplete="off"
                spellcheck="false"
              />
            </div>
            @if (row.color().invalid()) {
              <span role="alert" class="col-span-full" i18n
                >Enter six hex digits after #, for example #086658.</span
              >
            }
          }
        </div>
      }
      <button type="button" class="add-style" (click)="guide().add()">
        <svg
          width="18"
          height="18"
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        >
          <path d="M10 3v14M3 10h14" />
        </svg>
        <ng-container i18n>Add entry</ng-container>
      </button>
      @if (notes()) {
        <label class="block mt-3"
          ><ng-container i18n>Existing style notes</ng-container
          ><textarea
            class="form-textarea"
            [formField]="guide().notes"
          ></textarea>
        </label>
      }
    </fieldset>
  `,
})
export class StyleGuideFields {
  label = label;
  spoken = spoken;
  guide = input.required<StyleGuideForm>();
  /** Shows the free text of projects from before the style guide. */
  notes = input(false);
}
