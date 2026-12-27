import {
  Component,
  computed,
  effect,
  input,
  signal,
  viewChild,
  ElementRef,
} from "@angular/core";
import { MarkdownPreview } from "./markdown";

const syntax =
  /(```[^\n]*[\s\S]*?(?:```|$)|`[^`\n]+`|^ {0,3}(?:#{1,6}(?=\s)|>|[-+*](?=\s)|\d+[.)](?=\s))|!?\[[^\]\n]+\]\([^\n)]*\)|\*\*|__|~~|[*_])/gm;

@Component({
  selector: "lit-markdown-editor",
  imports: [MarkdownPreview],
  template: `
    <div
      class="markdown-controls"
      role="group"
      aria-label="Markdown editing mode"
      i18n-aria-label
    >
      <button
        type="button"
        class="soft"
        [attr.aria-pressed]="!raw()"
        (click)="raw.set(false)"
        i18n
      >
        Toolbar
      </button>
      <button
        type="button"
        class="soft"
        [attr.aria-pressed]="raw()"
        (click)="raw.set(true)"
        i18n
      >
        Raw Markdown
      </button>
    </div>
    @if (!raw()) {
      <div
        class="markdown-controls"
        role="group"
        aria-label="Markdown formatting"
        i18n-aria-label
      >
        <button type="button" class="soft" (click)="insert('**', '**')" i18n>
          Bold
        </button>
        <button type="button" class="soft" (click)="insert('*', '*')" i18n>
          Italic
        </button>
        <button type="button" class="soft" (click)="prefix('## ')" i18n>
          Heading
        </button>
        <button type="button" class="soft" (click)="prefix('- ')" i18n>
          List
        </button>
        <button type="button" class="soft" (click)="prefix('> ')" i18n>
          Quote
        </button>
        <button
          type="button"
          class="soft"
          (click)="insert(codeMarker, codeMarker)"
          i18n
        >
          Code
        </button>
        <button type="button" class="soft" (click)="link()" i18n>Link</button>
      </div>
    }
    <div class="markdown-input" [class.markdown-raw]="raw()">
      <pre
        #mirror
        aria-hidden="true"
      >@if (raw()) {@for(part of parts(); track $index){<span [class.syntax-token]="$index%2===1">{{part}}</span>}}{{trailingLine}}</pre>
      <ng-content />
    </div>
    <lit-markdown-preview [text]="text()" />
  `,
})
export class MarkdownEditor {
  trailingLine = "\n";
  codeMarker = "`";
  editor = input.required<HTMLTextAreaElement>();
  text = input.required<string>();
  raw = signal(false);
  mirror = viewChild.required<ElementRef<HTMLPreElement>>("mirror");
  constructor() {
    effect((onCleanup) => {
      const field = this.editor();
      const mirror = this.mirror().nativeElement;
      const sync = () => {
        mirror.scrollTop = field.scrollTop;
        mirror.scrollLeft = field.scrollLeft;
      };
      field.addEventListener("scroll", sync, { passive: true });
      if (this.raw()) requestAnimationFrame(sync);
      onCleanup(() => field.removeEventListener("scroll", sync));
    });
  }
  parts = computed(() => this.text().split(syntax));

  insert(before: string, after: string) {
    const field = this.editor();
    const { selectionStart: start, selectionEnd: end, value } = field;
    const selected = value.slice(start, end);
    this.replace(
      start,
      end,
      before + selected + after,
      start + before.length,
      end + before.length,
    );
  }

  link() {
    const field = this.editor();
    const { selectionStart: start, selectionEnd: end, value } = field;
    const label = value.slice(start, end);
    const url = "https://";
    const urlStart = start + label.length + 3;
    this.replace(
      start,
      end,
      "[" + label + "](" + url + ")",
      urlStart,
      urlStart + url.length,
    );
  }

  prefix(marker: string) {
    const field = this.editor();
    const { selectionStart: start, selectionEnd: end, value } = field;
    const first = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
    const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
    const prefixed = value
      .slice(first, last)
      .split("\n")
      .map((line) => marker + line)
      .join("\n");
    this.replace(
      first,
      last,
      prefixed,
      first + marker.length,
      first + prefixed.length,
    );
  }

  private replace(
    start: number,
    end: number,
    value: string,
    selectStart: number,
    selectEnd: number,
  ) {
    const field = this.editor();
    if (
      field.disabled ||
      field.readOnly ||
      (field.maxLength >= 0 &&
        field.value.length - (end - start) + value.length > field.maxLength)
    ) {
      field.focus();
      return;
    }
    field.focus();
    field.setRangeText(value, start, end);
    field.setSelectionRange(selectStart, selectEnd);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
}
