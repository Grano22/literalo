import { Component, input, signal } from "@angular/core";
import { fields, type Item } from "../../../packages/shared";
import { label } from "./labels";
import type { Workspace } from "./workspace";

type Notice = { text: string; failed?: boolean; again?: () => void };

/** Saves single values of the record a page shows. */
export class RecordEdits {
  notice = signal<Notice | null>(null);
  constructor(
    private store: Workspace,
    private record: () => Item,
  ) {}
  saveTitle = (title: string) =>
    this.edit(
      $localize`Name`,
      (item) => item.title,
      (item, value) => void (item.title = value),
      title,
    );
  /** Stable functions, because the fields receive them as inputs. */
  save = Object.fromEntries(
    Object.values(fields)
      .flat()
      .map((field) => [field, (value: string) => this.set(field, value)]),
  );
  set(field: string, value = "", record = this.record) {
    return this.edit(
      label(field),
      (item) => item.data[field] ?? "",
      (item, value) => {
        if (value) item.data[field] = value;
        else delete item.data[field];
      },
      value,
      record,
    );
  }
  /** Saves one part and offers to take it back, or to try again. */
  async edit<T>(
    name: string,
    read: (item: Item) => T,
    write: (item: Item, value: T) => void,
    value: T,
    record = this.record,
  ): Promise<boolean> {
    const before = read(record());
    if (JSON.stringify(before) === JSON.stringify(value)) return true;
    const again = (next: T) => () => {
      this.notice.set(null);
      void this.edit(name, read, write, next, record);
    };
    const reason = await this.store.change(record().id, read, write, value);
    this.notice.set(
      reason
        ? { text: name + " · " + reason, failed: true, again: again(value) }
        : {
            text: $localize`Saved · ${name}:field:`,
            again: again(before),
          },
    );
    return !reason;
  }
}

@Component({
  selector: "lit-notice",
  template: `
    <div
      class="notice-area"
      [attr.role]="edits().notice()?.failed ? 'alert' : 'status'"
    >
      @if (edits().notice(); as message) {
        <div class="notice" [class.failed]="message.failed">
          <span>{{ message.text }}</span>
          @if (message.again; as again) {
            <button type="button" class="again" (click)="again()">
              @if (message.failed) {
                <ng-container i18n>Try again</ng-container>
              } @else {
                <ng-container i18n>Undo</ng-container>
              }
            </button>
          }
          <button
            type="button"
            aria-label="Dismiss"
            i18n-aria-label
            (click)="edits().notice.set(null)"
          >
            ×
          </button>
        </div>
      }
    </div>
  `,
})
export class NoticeBar {
  edits = input.required<RecordEdits>();
}
