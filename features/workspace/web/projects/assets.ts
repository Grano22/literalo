import { Component, input, output, signal } from "@angular/core";
import {
  acceptsAsset,
  formats,
  maxFileSize,
  pictureLimit,
  type AssetKey,
  type Attachment,
} from "../../../../packages/shared";

@Component({
  selector: "lit-assets",
  template: ` <fieldset [attr.aria-label]="field()">
    <legend>{{ field() }}</legend>
    <div
      class="drop"
      [class.over]="over()"
      (dragover)="$event.preventDefault(); over.set(true)"
      (dragleave)="over.set(false)"
      (drop)="drop($event)"
    >
      <svg
        aria-hidden="true"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M12 16V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4" />
      </svg>
      <div class="flex-1">
        <div class="text-sm font-semibold">
          {{ multiple ? "Drop pictures here" : "Drop a file here" }}
        </div>
        <div class="text-xs text-slate-600">
          {{
            field() === "Brand book" ? "PDF or image" : "AVIF, WebP, PNG, JPEG"
          }}
          · 512 KiB{{ multiple ? " each · up to " + limit : "" }}
        </div>
      </div>
      <input
        hidden
        #picker
        type="file"
        [multiple]="multiple"
        [accept]="accept"
        [attr.aria-label]="field()"
        (change)="load(picker.files); picker.value = ''"
      />
      <button
        type="button"
        [disabled]="busy() || (multiple && files().length >= limit)"
        (click)="picker.click()"
      >
        {{ !multiple && files().length ? "Replace" : "Upload" }}
      </button>
    </div>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    <ul aria-live="polite">
      @for (file of files(); track $index) {
        <li class="asset-row">
          @if (file.content && file.type.startsWith("image/")) {
            <img
              alt=""
              [src]="'data:' + file.type + ';base64,' + file.content"
            />
          } @else {
            <small>{{
              file.blob && !file.content ? "○ External" : "File"
            }}</small>
          }
          <span class="min-w-0 flex-1 wrap-anywhere">{{ file.name }}</span>
          <button
            type="button"
            [attr.aria-label]="'Remove ' + file.name"
            [disabled]="busy()"
            (click)="remove($index)"
          >
            ×
          </button>
        </li>
      }
    </ul>
  </fieldset>`,
})
export class Assets {
  field = input.required<AssetKey>();
  files = input.required<Attachment[]>();
  busy = input.required<boolean>();
  loading = output<boolean>();
  changed = output<Attachment[]>();
  error = signal("");
  over = signal(false);
  limit = pictureLimit;
  get multiple() {
    return this.field() === "Pictures";
  }
  get accept() {
    return formats.filter((t) => acceptsAsset(this.field(), t)).join(",");
  }
  drop(event: DragEvent) {
    event.preventDefault();
    this.over.set(false);
    if (event.dataTransfer) this.load(event.dataTransfer.files);
  }
  remove(index: number) {
    this.error.set("");
    this.changed.emit(this.files().filter((_, i) => i !== index));
  }
  async load(list: FileList | null) {
    if (!list?.length || this.busy()) return;
    const files = Array.from(list);
    const existing = this.multiple ? this.files() : [];
    if (existing.length + files.length > (this.multiple ? this.limit : 1)) {
      this.error.set(
        this.multiple
          ? "Choose up to " + this.limit + " pictures in total."
          : "Choose one file at a time.",
      );
      return;
    }
    if (
      files.some(
        (f) =>
          !f.size ||
          f.size > maxFileSize ||
          f.name.length > 255 ||
          !acceptsAsset(this.field(), f.type),
      )
    ) {
      this.error.set("Choose a supported, nonempty file up to 512 KiB.");
      return;
    }
    this.loading.emit(true);
    this.error.set("");
    try {
      const next = await Promise.all(
        files.map(async (file) => ({
          name: file.name,
          type: file.type as Attachment["type"],
          content: await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          }),
        })),
      );
      this.changed.emit([...existing, ...next]);
    } catch {
      this.error.set("Could not read the selected files.");
    } finally {
      this.loading.emit(false);
    }
  }
}
