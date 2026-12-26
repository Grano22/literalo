import { Component, computed, model } from "@angular/core";
import { spoken } from "./labels";

export function splitTags(value = "") {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

@Component({
  selector: "lit-tags",
  template: `
    <label for="tag-entry" i18n>Tags</label>
    <div class="tag-cloud">
      @for (tag of tags(); track $index) {
        <span class="tag-chip"
          >{{ tag }}
          <button
            type="button"
            [attr.aria-label]="spoken.removeTag(tag)"
            (click)="remove($index)"
          >
            ×
          </button>
        </span>
      }
      <input
        #entry
        id="tag-entry"
        type="text"
        autocomplete="off"
        placeholder="Add tags…"
        i18n-placeholder
        aria-describedby="tag-help"
        [maxLength]="remaining()"
        (keydown)="key($event, entry)"
        (blur)="add(entry)"
        (input)="parse(entry)"
      />
    </div>
    <span id="tag-help" class="text-xs text-slate-600" i18n
      >Press Enter or comma to add a tag.</span
    >
  `,
})
export class Tags {
  spoken = spoken;
  value = model<string>();
  tags = computed(() => splitTags(this.value()));
  remaining = computed(() =>
    Math.max(0, 12000 - (this.value()?.length || 0) - 2),
  );
  remove(index: number) {
    this.value.set(
      this.tags()
        .filter((_, i) => i !== index)
        .join(", "),
    );
  }
  parse(entry: HTMLInputElement) {
    if (entry.value.includes(",")) this.add(entry);
  }
  key(event: KeyboardEvent, entry: HTMLInputElement) {
    if (event.isComposing) return;
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      this.add(entry);
    } else if (
      event.key === "Backspace" &&
      !entry.value &&
      this.tags().length
    ) {
      this.remove(this.tags().length - 1);
    }
  }
  add(entry: HTMLInputElement) {
    const added = splitTags(entry.value);
    entry.value = "";
    if (!added.length) return;
    const tags = [...this.tags()];
    const seen = new Set(tags.map((tag) => tag.toLowerCase()));
    for (const tag of added) {
      if (!seen.has(tag.toLowerCase())) tags.push(tag);
      seen.add(tag.toLowerCase());
    }
    this.value.set(tags.join(", "));
  }
}
