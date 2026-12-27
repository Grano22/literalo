import { Component, computed, input } from "@angular/core";
import { toHtml } from "./render";

/** A Markdown file. Angular looks at the HTML again and keeps only text. */
@Component({
  selector: "lit-document",
  template: `<div class="markdown" tabindex="0" [innerHTML]="html()"></div>`,
})
export class DocumentText {
  text = input.required<string>();
  html = computed(() => toHtml(this.text()));
}
