import { all, createLowlight } from "lowlight";

export const codeLanguages = createLowlight(all);
const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type Node = ReturnType<typeof codeLanguages.highlight>["children"][number];

export function codeParts(source: string, language: string) {
  const parts: { text: string; kind: string }[] = [];
  if (!codeLanguages.registered(language)) return parts;
  function collect(node: Node, kind = "") {
    if (node.type === "text") {
      parts.push({ text: node.value, kind });
      return;
    }
    if (node.type !== "element" || node.tagName !== "span") return;
    const names = Array.isArray(node.properties.className)
      ? node.properties.className
      : [];
    const classes = names
      .filter((name) => typeof name === "string" && /^[\w-]+$/.test(name))
      .join(" ");
    for (const child of node.children)
      collect(child, [kind, classes].filter(Boolean).join(" "));
  }
  try {
    for (const child of codeLanguages.highlight(language, source).children)
      collect(child);
    return parts;
  } catch {
    return [];
  }
}

export function highlightCode(source: string, language: string) {
  return codeParts(source, language)
    .map(({ text, kind }) =>
      kind
        ? '<span class="' + kind + '">' + escape(text) + "</span>"
        : escape(text),
    )
    .join("");
}
