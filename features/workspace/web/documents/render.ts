import MarkdownIt from "markdown-it";

const parser = new MarkdownIt({ html: false });
// Every address becomes a token, so that the rules below can decide on it.
parser.validateLink = () => true;
const escaped = parser.utils.escapeHtml;
const { rules } = parser.renderer;
// The page already has a title and headings of its own.
const level = (tag: string) => "h" + Math.min(6, Number(tag[1]) + 2);
rules.heading_open = (tokens, i) => `<${level(tokens[i].tag)}>`;
rules.heading_close = (tokens, i) => `</${level(tokens[i].tag)}>\n`;
// Links in a repository lead nowhere here, so only their text is left.
const outside = (href: string) => /^(https?:\/\/|mailto:)/i.test(href);
rules.link_open = (tokens, i) => {
  const href = String(tokens[i].attrGet("href"));
  return outside(href)
    ? `<a href="${escaped(href)}" target="_blank" rel="noopener noreferrer">`
    : "";
};
rules.link_close = (tokens, i) => {
  // Links are never inside of each other.
  const open = tokens.slice(0, i).findLast(({ type }) => type === "link_open");
  return outside(String(open?.attrGet("href"))) ? "</a>" : "";
};
// Nothing is loaded from other places.
rules.image = (tokens, i) =>
  tokens[i].content ? `[${escaped(tokens[i].content)}]` : "";
parser.core.ruler.after("inline", "boxes", ({ tokens }) =>
  tokens.forEach(({ type, children }, i) => {
    const text = children?.[0];
    if (type === "inline" && tokens[i - 2]?.type === "list_item_open" && text)
      text.content = text.content
        .replace(/^\[ \] /, "☐ ")
        .replace(/^\[[xX]\] /, "☑ ");
  }),
);
/** Markdown as HTML that has only elements for text. */
export const toHtml = (text: string) =>
  parser.render(text.replace(/^\uFEFF/, ""));
