import {
  Component,
  computed,
  effect,
  ElementRef,
  input,
  signal,
  viewChild,
} from "@angular/core";
import MarkdownIt from "markdown-it";
import type { highlightCode } from "./code-highlighting";

const syntax = new MarkdownIt({ html: false, breaks: true }).disable("image");
export function safeMarkdownLink(url: string) {
  return /^https?:\/\//i.test(url) || sectionHash(url) !== null;
}
syntax.validateLink = safeMarkdownLink;

function sectionHash(url: string) {
  if (!url.startsWith("#")) return null;
  try {
    const slug = decodeURIComponent(url.slice(1));
    return /^[\p{L}\p{N}_-]+$/u.test(slug) ? slug : null;
  } catch {
    return null;
  }
}

export const renderMarkdown = (text: string) => syntax.render(text);
type Heading = { title: string; slug: string; depth: number };
type MarkdownEnv = { highlight?: typeof highlightCode };
const alertLabels = {
  NOTE: $localize`Note`,
  TIP: $localize`Tip`,
  IMPORTANT: $localize`Important`,
  WARNING: $localize`Warning`,
  CAUTION: $localize`Caution`,
};
const fence = syntax.renderer.rules.fence!;
syntax.renderer.rules.fence = (tokens, index, options, env, self) => {
  const token = tokens[index];
  const language = token.info.trim().split(/\s+/, 1)[0].toLowerCase();
  const html =
    language &&
    (env as MarkdownEnv | undefined)?.highlight?.(token.content, language);
  if (!html) return fence(tokens, index, options, env, self);
  return '<pre><code class="hljs">' + html + "</code></pre>\n";
};

function slugify(text: string) {
  return (
    text
      .toLowerCase()
      .normalize("NFC")
      .trim()
      .replace(/[^\p{L}\p{N}_\s-]/gu, "")
      .replace(/\s+/g, "-") || "section"
  );
}

function documentMarkdown(text: string, highlight?: typeof highlightCode) {
  const env: MarkdownEnv = { highlight };
  const tokens = syntax.parse(text, env);
  const headings: Heading[] = [];
  const used = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i],
      next = tokens[i + 1];
    if (token.type === "heading_open" && next?.type === "inline") {
      const title =
        next.children
          ?.map((child) =>
            ["text", "code_inline"].includes(child.type) ? child.content : "",
          )
          .join("")
          .trim() || next.content;
      const base = slugify(title);
      let slug = base;
      for (let suffix = 1; used.has(slug); suffix++) slug = base + "-" + suffix;
      used.add(slug);
      token.attrJoin("class", "md-section-" + headings.length);
      headings.push({ title, slug, depth: Number(token.tag.slice(1)) });
    }
    const inline = tokens[i + 2];
    if (
      token.type === "blockquote_open" &&
      next?.type === "paragraph_open" &&
      inline?.type === "inline"
    ) {
      const match =
        /^\\?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\\?\][ \t]*\\?(?:\n|$)/.exec(
          inline.content,
        );
      if (!match) continue;
      const kind = match[1] as keyof typeof alertLabels;
      token.attrJoin("class", "md-alert md-alert-" + kind.toLowerCase());
      const body = inline.content.slice(match[0].length);
      inline.content = "**" + alertLabels[kind] + "**\n" + body;
      syntax.inline.parse(inline.content, syntax, env, (inline.children = []));
    }
  }
  return {
    headings,
    html: syntax.renderer.render(tokens, syntax.options, env),
  };
}

@Component({
  selector: "lit-markdown",
  template: `
    @if (doc().headings.length) {
      <details class="md-toc">
        <summary i18n>Table of contents</summary>
        <ol>
          @for (heading of doc().headings; track heading.slug; let i = $index) {
            <li [class]="'md-toc-level-' + heading.depth">
              <a [attr.href]="'#' + heading.slug" (click)="jump($event, i)">{{
                heading.title
              }}</a>
            </li>
          }
        </ol>
      </details>
    }
    <div
      #body
      class="discussion-markdown"
      [innerHTML]="doc().html"
      (click)="follow($event)"
    ></div>
  `,
})
export class Markdown {
  text = input.required<string>();
  private highlight = signal<typeof highlightCode | undefined>(undefined);
  private requested = false;
  private body = viewChild.required<ElementRef<HTMLElement>>("body");
  doc = computed(() => documentMarkdown(this.text(), this.highlight()));
  constructor() {
    effect(() => {
      const text = this.text();
      if (this.requested || !/(?:```|~~~)/.test(text)) return;
      this.requested = true;
      void import("./code-highlighting")
        .then((module) => this.highlight.set(module.highlightCode))
        .catch(() => undefined);
    });
  }
  follow(event: MouseEvent) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const href = target.closest("a")?.getAttribute("href");
    if (!href?.startsWith("#")) return;
    const slug = sectionHash(href);
    const index = this.doc().headings.findIndex(
      (heading) => heading.slug === slug,
    );
    this.jump(event, index);
  }
  jump(event: Event, index: number) {
    event.preventDefault();
    if (index < 0) return;
    const target = this.body().nativeElement.querySelector<HTMLElement>(
      ".md-section-" + index,
    );
    if (!target) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  }
}
