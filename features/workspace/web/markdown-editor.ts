import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  SecurityContext,
  signal,
  viewChild,
} from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import { parser, GFM } from "@lezer/markdown";
import type { Editor } from "@tiptap/core";
import type { createVisualEditor } from "./visual-markdown";
import { renderMarkdown } from "./markdown";

type Mode = "raw" | "visual" | "split";
const markdown = parser.configure(GFM);
const tools = [
  ["bold", $localize`Bold`, "M6 4h7a4 4 0 010 8H6zm0 8h8a4 4 0 010 8H6z"],
  ["italic", $localize`Italic`, "M11 4h8M5 20h8M15 4 9 20"],
  ["heading", $localize`Heading`, "M5 4v16M19 4v16M5 12h14"],
  [
    "list",
    $localize`List`,
    "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  ],
  ["quote", $localize`Quote`, "M10 8H4v7h6v-3H4m16-4h-6v7h6v-3h-6"],
  ["code", $localize`Code`, "m8 6-6 6 6 6m8-12 6 6-6 6m-2-14-4 16"],
  [
    "link",
    $localize`Link`,
    "M10 14l4-4m-6 6-2 2a3 3 0 01-4-4l5-5a3 3 0 014 0m5-1 2-2a3 3 0 014 4l-5 5a3 3 0 01-4 0",
  ],
] as const;
type Tool = (typeof tools)[number][0];
const http = (url: string) => /^https?:\/\//i.test(url);

@Component({
  selector: "lit-markdown-editor",
  template: `
    <div class="md-editor">
      <div class="md-toolbar">
        <div
          class="md-actions"
          role="group"
          aria-label="Markdown formatting"
          i18n-aria-label
        >
          @for (tool of tools; track tool[0]) {
            <button
              type="button"
              [attr.aria-label]="tool[1]"
              [title]="tool[1]"
              (mousedown)="$event.preventDefault()"
              (click)="format(tool[0])"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path [attr.d]="tool[2]" />
              </svg>
            </button>
          }
        </div>
        <div
          class="md-modes"
          role="group"
          aria-label="Markdown editing mode"
          i18n-aria-label
        >
          @for (view of modes; track view.id) {
            <button
              type="button"
              [attr.aria-pressed]="mode() === view.id"
              (click)="select(view.id)"
            >
              {{ view.label }}
            </button>
          }
        </div>
      </div>
      @if (linkOpen()) {
        <div class="md-link">
          <label
            ><span i18n>Link URL</span>
            <input
              #url
              type="url"
              class="form-input"
              placeholder="https://example.com"
          /></label>
          <button type="button" class="soft" (click)="addLink(url.value)" i18n>
            Insert link
          </button>
          <button type="button" class="soft" (click)="linkOpen.set(false)" i18n>
            Cancel
          </button>
        </div>
      }
      <div class="md-panes" [class.md-split]="mode() === 'split'">
        <div
          class="md-raw"
          [hidden]="mode() === 'visual'"
          (focusin)="active = 'raw'"
        >
          <pre
            #mirror
            aria-hidden="true"
          >@if(mode()!=='visual'){@for(part of parts();track $index){<span [class]="part.kind">{{part.text}}</span>}}{{lineEnd}}</pre>
          <ng-content />
        </div>
        <div
          class="md-visual discussion-markdown"
          #visual
          [hidden]="mode() === 'raw'"
          (focusin)="active = 'visual'"
        ></div>
      </div>
    </div>
    @if (problem()) {
      <p role="alert">{{ problem() }}</p>
    }
  `,
})
export class MarkdownEditor {
  editor = input.required<HTMLTextAreaElement>();
  text = input.required<string>();
  mode = signal<Mode>("raw");
  tools = tools;
  modes: { id: Mode; label: string }[] = [
    { id: "raw", label: $localize`Raw` },
    { id: "visual", label: $localize`Visual` },
    { id: "split", label: $localize`Split` },
  ];
  active: "raw" | "visual" = "raw";
  linkOpen = signal(false);
  problem = signal("");
  lineEnd = "\n";
  mirror = viewChild.required<ElementRef<HTMLPreElement>>("mirror");
  visual = viewChild.required<ElementRef<HTMLDivElement>>("visual");
  private sanitizer = inject(DomSanitizer);
  private rich?: Editor;
  private factory = signal<typeof createVisualEditor | null>(null);
  private richSource = "";
  parts = computed(() => {
    const text = this.text();
    const parts: { text: string; kind: string }[] = [];
    let last = 0;
    highlightTree(markdown.parse(text), classHighlighter, (from, to, kind) => {
      if (from > last) parts.push({ text: text.slice(last, from), kind: "" });
      parts.push({ text: text.slice(from, to), kind });
      last = to;
    });
    if (last < text.length) parts.push({ text: text.slice(last), kind: "" });
    return parts;
  });

  constructor() {
    effect((cleanup) => {
      const field = this.editor();
      const mirror = this.mirror().nativeElement;
      const sync = () => {
        mirror.scrollTop = field.scrollTop;
        mirror.scrollLeft = field.scrollLeft;
      };
      field.addEventListener("scroll", sync, { passive: true });
      cleanup(() => field.removeEventListener("scroll", sync));
    });
    effect(() => {
      const source = this.text();
      const factory = this.factory();
      if (factory && this.mode() !== "raw") this.loadVisual(source, factory);
    });
    inject(DestroyRef).onDestroy(() => this.rich?.destroy());
  }

  private safeHtml(source: string) {
    return (
      this.sanitizer.sanitize(SecurityContext.HTML, renderMarkdown(source)) ??
      ""
    );
  }

  private loadVisual(source: string, factory: typeof createVisualEditor) {
    if (!this.rich) {
      this.richSource = source;
      this.rich = factory(
        this.visual().nativeElement,
        this.safeHtml(source),
        (value) => this.safeHtml(value),
        ({ editor }) => {
          const value = editor.getMarkdown();
          const field = this.editor();
          if (field.maxLength >= 0 && value.length > field.maxLength) {
            editor.commands.setContent(this.safeHtml(this.richSource), {
              emitUpdate: false,
            });
            this.problem.set(
              $localize`The Markdown exceeds the character limit.`,
            );
            return;
          }
          this.richSource = value;
          this.problem.set("");
          field.value = value;
          field.dispatchEvent(new Event("input", { bubbles: true }));
        },
      );
    } else if (source !== this.richSource) {
      this.richSource = source;
      this.rich.commands.setContent(this.safeHtml(source), {
        emitUpdate: false,
      });
    }
  }

  async select(mode: Mode) {
    this.mode.set(mode);
    this.linkOpen.set(false);
    this.active = mode === "raw" ? "raw" : "visual";
    if (mode !== "raw" && !this.factory()) {
      try {
        this.factory.set(
          (await import("./visual-markdown")).createVisualEditor,
        );
      } catch {
        this.mode.set("raw");
        this.active = "raw";
        this.problem.set($localize`The visual editor could not load.`);
      }
    }
  }

  format(tool: Tool) {
    if (tool === "link") {
      this.linkOpen.update((value) => !value);
      return;
    }
    if (this.active === "visual" && this.mode() !== "raw" && this.rich) {
      const command = this.rich.chain().focus();
      switch (tool) {
        case "bold":
          command.toggleBold().run();
          break;
        case "italic":
          command.toggleItalic().run();
          break;
        case "heading":
          command.toggleHeading({ level: 2 }).run();
          break;
        case "list":
          command.toggleBulletList().run();
          break;
        case "quote":
          command.toggleBlockquote().run();
          break;
        case "code":
          command.toggleCode().run();
          break;
      }
    } else if (tool === "heading" || tool === "list" || tool === "quote") {
      this.prefix(tool === "heading" ? "## " : tool === "list" ? "- " : "> ");
    } else {
      const mark = tool === "bold" ? "**" : tool === "italic" ? "*" : "`";
      this.wrap(mark, mark);
    }
  }

  addLink(value: string) {
    if (!http(value) || /[\s()<>]/.test(value)) {
      this.problem.set($localize`Enter an HTTP or HTTPS link.`);
      return;
    }
    this.problem.set("");
    this.linkOpen.set(false);
    if (this.active === "visual" && this.mode() !== "raw" && this.rich) {
      const command = this.rich.chain().focus();
      if (this.rich.state.selection.empty)
        command
          .insertContent({
            type: "text",
            text: value,
            marks: [{ type: "link", attrs: { href: value } }],
          })
          .run();
      else command.setLink({ href: value }).run();
    } else this.wrap("[", "](" + value + ")", value);
  }

  private wrap(before: string, after: string, fallback = "") {
    const { selectionStart: start, selectionEnd: end, value } = this.editor();
    const selected = value.slice(start, end) || fallback;
    this.replace(
      start,
      end,
      before + selected + after,
      start + before.length,
      start + before.length + selected.length,
    );
  }

  private prefix(marker: string) {
    const { selectionStart: start, selectionEnd: end, value } = this.editor();
    const first = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
    const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
    const lines = value
      .slice(first, last)
      .split("\n")
      .map((line) => marker + line)
      .join("\n");
    this.replace(
      first,
      last,
      lines,
      first + marker.length,
      first + lines.length,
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
    if (field.disabled || field.readOnly) return;
    if (
      field.maxLength >= 0 &&
      field.value.length - (end - start) + value.length > field.maxLength
    ) {
      this.problem.set($localize`The Markdown exceeds the character limit.`);
      return;
    }
    this.problem.set("");
    field.focus();
    field.setRangeText(value, start, end);
    field.setSelectionRange(selectStart, selectEnd);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }
}
