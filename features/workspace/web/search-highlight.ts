import { Component, computed, input } from "@angular/core";

type Part = { text: string; color: number };

@Component({
  selector: "lit-search-highlight",
  // In one line, because spaces between the parts would show in the text.
  template:
    "@for (part of parts(); track $index) {@if (part.color < 0) {<span>{{ part.text }}</span>} @else {<mark [class]=\"'search-hit-' + part.color\">{{ part.text }}</mark>}}",
})
export class SearchHighlight {
  text = input.required<string>();
  terms = input<string[]>([]);
  parts = computed(() => {
    const text = this.text();
    const lower = text.toLowerCase();
    const terms = this.terms()
      .map((term) => term.trim().toLowerCase())
      .filter(Boolean);
    const parts: Part[] = [];
    let index = 0;
    let plain = 0;
    while (index < text.length) {
      const color = terms.findIndex((term) => lower.startsWith(term, index));
      if (color < 0) {
        index++;
        continue;
      }
      if (plain < index)
        parts.push({ text: text.slice(plain, index), color: -1 });
      const term = terms[color];
      parts.push({ text: text.slice(index, index + term.length), color });
      index += term.length;
      plain = index;
    }
    if (plain < text.length) parts.push({ text: text.slice(plain), color: -1 });
    return parts;
  });
}
