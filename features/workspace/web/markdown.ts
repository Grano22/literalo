import { Component, computed, input } from "@angular/core";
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
