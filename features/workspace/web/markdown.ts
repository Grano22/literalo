import { Component, computed, input, signal } from "@angular/core";
import MarkdownIt from "markdown-it";

const parser = new MarkdownIt({ html: false, breaks: true }).disable("image");
parser.validateLink = (url) => /^https?:\/\//i.test(url);

export const renderMarkdown = (text: string) => parser.render(text);

@Component({
  selector: "lit-markdown",
  template: `<div class="discussion-markdown" [innerHTML]="html()"></div>`,
})
export class Markdown {
  text = input.required<string>();
  html = computed(() => renderMarkdown(this.text()));
}

@Component({
  selector: "lit-markdown-preview",
  imports: [Markdown],
  template: `
    <button
      class="soft"
      type="button"
      [attr.aria-expanded]="shown()"
      (click)="shown.update((value) => !value)"
    >
      @if (shown()) {
        <ng-container i18n>Hide preview</ng-container>
      } @else {
        <ng-container i18n>Preview Markdown</ng-container>
      }
    </button>
    @if (shown()) {
      <section
        class="markdown-preview"
        aria-label="Markdown preview"
        i18n-aria-label
      >
        @if (text().trim()) {
          <lit-markdown [text]="text()" />
        } @else {
          <p i18n>Nothing to preview yet.</p>
        }
      </section>
    }
  `,
})
export class MarkdownPreview {
  text = input.required<string>();
  shown = signal(false);
}
