import { Component, input } from "@angular/core";
import { isModel, type Item } from "../../../../packages/shared";

/** The address of a stored file. It changes with the content. */
export const fileAddress = ({ id, file }: Item) =>
  file?.content
    ? `data:${file.type};base64,${file.content}`
    : "/attachments/" + id + "/" + file?.blob;
export const kindOfFile = (type = "") =>
  type.startsWith("image/")
    ? $localize`Picture`
    : isModel(type)
      ? $localize`3D model`
      : type.startsWith("font/")
        ? $localize`Font`
        : type === "application/pdf"
          ? $localize`PDF`
          : $localize`Text`;

/** Shows a picture, or a sign for the other kinds of files. */
@Component({
  selector: "lit-preview",
  template: `
    @if (type().startsWith("image/")) {
      <img alt="" loading="lazy" decoding="async" [src]="address()" />
    } @else {
      <svg
        aria-hidden="true"
        width="44"
        height="44"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        @if (type().startsWith("font/")) {
          <path
            d="M3 19 9 5l6 14 M5 15h8 M16 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19 13v6"
          />
        } @else if (isModel(type())) {
          <path
            d="m12 3 8 4.5v9L12 21l-8-4.500v-9z M4 7.500l8 4.500 8-4.500 M12 12v9"
          />
        } @else {
          <path d="M6 3h8l5 5v13H6z M14 3v5h5 M9 13h7 M9 17h5" />
        }
      </svg>
    }
  `,
})
export class Preview {
  isModel = isModel;
  type = input("");
  address = input.required<string>();
}
