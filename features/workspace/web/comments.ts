import { MarkdownEditor } from "./markdown-editor";
import { Markdown } from "./markdown";
import { Component, computed, inject, input, signal } from "@angular/core";
import { formats, maxFileSize } from "../../../packages/shared";
import { nameHints } from "./labels";
import { readAttachment } from "./read-file";
import { Workspace } from "./workspace";

/** The comments of a record, with a place to write the next one. */
@Component({
  selector: "lit-comments",
  imports: [Markdown, MarkdownEditor],
  template: `
    <form class="comment-form" (submit)="send($event, text, upload)">
      <lit-markdown-editor [editor]="text" [text]="body()">
        <label>
          <span>
            @if (discussion()) {
              <ng-container i18n>Write a reply</ng-container>
            } @else {
              <ng-container i18n>Add a comment</ng-container>
            }
          </span>
          <textarea
            #text
            class="form-textarea"
            name="comment"
            rows="2"
            required
            (input)="body.set(text.value)"
            maxlength="2000"
            [placeholder]="hint"
          ></textarea>
        </label>
      </lit-markdown-editor>
      <div class="comment-tools">
        <input
          #upload
          type="file"
          aria-label="Attachment, up to 512 KiB"
          i18n-aria-label
          [accept]="accept"
        />
        <button
          type="submit"
          class="primary"
          [disabled]="busy() || !body().trim()"
        >
          @if (discussion()) {
            <ng-container i18n>Post reply</ng-container>
          } @else {
            <ng-container i18n>Comment</ng-container>
          }
        </button>
      </div>
      <p role="alert">{{ problem() }}</p>
    </form>
    <ol class="comments">
      @for (comment of comments(); track comment.id) {
        <li>
          <span class="comment-face" aria-hidden="true">{{
            (comment.createdBy?.name ?? "?").slice(0, 1)
          }}</span>
          <div>
            @if (comment.createdBy) {
              <b>{{ comment.createdBy.name }}</b>
            }
            <lit-markdown [text]="comment.title" />
            @if (comment.file; as file) {
              <button
                type="button"
                class="soft"
                (click)="store.download(file, comment.id)"
              >
                <ng-container i18n>Download {{ file.name }}</ng-container>
              </button>
            }
          </div>
        </li>
      } @empty {
        <li class="hint" i18n>No comments yet.</li>
      }
    </ol>
  `,
})
export class Comments {
  store = inject(Workspace);
  parent = input.required<string>();
  discussion = input(false);
  body = signal("");
  hint = nameHints.Comment;
  accept = formats.join(",");
  busy = signal(false);
  problem = signal("");
  comments = computed(() =>
    this.store
      .items()
      .filter((x) => x.kind === "Comment" && x.parent === this.parent())
      .reverse(),
  );
  async send(
    event: Event,
    text: HTMLTextAreaElement,
    upload: HTMLInputElement,
  ) {
    event.preventDefault();
    const title = text.value.trim();
    const parent = this.parent();
    const file = upload.files?.[0];
    if (this.busy() || !title) return;
    if (
      file &&
      (!file.size ||
        file.size > maxFileSize ||
        !formats.some((type) => type === file.type))
    )
      return this.problem.set(
        $localize`Choose a supported image, PDF or text file up to 512 KiB.`,
      );
    this.busy.set(true);
    try {
      const problem = await this.store.create({
        kind: "Comment",
        parent,
        title,
        data: {},
        file: file && (await readAttachment(file)),
      });
      this.problem.set(problem);
      if (!problem) {
        text.value = upload.value = "";
        this.body.set("");
      }
    } catch {
      this.problem.set($localize`Unable to read the file.`);
    } finally {
      this.busy.set(false);
    }
  }
}
