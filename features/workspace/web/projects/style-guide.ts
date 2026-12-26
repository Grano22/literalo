import { signal } from "@angular/core";
import {
  applyEach,
  applyWhen,
  form,
  maxLength,
  pattern,
  required,
} from "@angular/forms/signals";
import {
  canRepeat,
  hexPattern,
  styleTypes,
  type StyleEntry,
} from "../../../../packages/shared";

type Row = {
  type: StyleEntry["type"];
  color: string;
  name: string;
  source: string;
};
const blank = { color: "#086658", name: "", source: "" };

export class StyleGuideForm {
  types = styleTypes;
  notes = form(signal(""), (path) => maxLength(path, 12000));
  rows = signal<Row[]>([]);
  fields = form(this.rows, (list) => {
    applyEach(list, (row) => {
      applyWhen(
        row,
        ({ value }) => value().type === "Text font",
        (font) => {
          required(font.name);
          required(font.source);
          pattern(font.name, /\S/);
          pattern(font.source, /\S/);
          maxLength(font.name, 200);
          maxLength(font.source, 2000);
        },
      );
      applyWhen(
        row,
        ({ value }) => value().type !== "Text font",
        (palette) => {
          required(palette.color);
          pattern(palette.color, hexPattern);
        },
      );
    });
  });
  reset(entries: StyleEntry[] = [], notes = "") {
    this.notes().reset(notes);
    this.fields().reset(entries.map((entry) => ({ ...blank, ...entry })));
  }
  taken(type: Row["type"], index: number) {
    return (
      !canRepeat(type) &&
      this.rows().some((row, i) => i !== index && row.type === type)
    );
  }
  add() {
    const type = this.types.find((t) => !this.taken(t, -1)) ?? "Brand color";
    this.rows.update((rows) => [...rows, { ...blank, type }]);
  }
  remove(index: number) {
    this.rows.update((rows) => rows.filter((_, i) => i !== index));
  }
  value(): StyleEntry[] {
    return this.rows().map(({ type, name, source, color }) =>
      type === "Text font"
        ? { type, name: name.trim(), source: source.trim() }
        : { type, color },
    );
  }
}
