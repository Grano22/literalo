import { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";

export function createVisualEditor(
  element: HTMLElement,
  content: string,
  safeHtml: (source: string) => string,
  onUpdate: (event: { editor: Editor }) => void,
) {
  const editor = new Editor({
    element,
    content,
    injectCSS: false,
    onUpdate,
    extensions: [
      StarterKit.configure({
        link: {
          openOnClick: false,
          autolink: false,
          linkOnPaste: false,
          isAllowedUri: (url) => /^https?:\/\//i.test(url),
        },
        underline: false,
      }),
      Markdown,
      TableKit.configure({ table: { resizable: false } }),
    ],
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": $localize`Visual Markdown editor`,
        "aria-multiline": "true",
      },
      handleDOMEvents: {
        paste(_view, event) {
          event.preventDefault();
          const text = event.clipboardData?.getData("text/plain");
          if (text) editor.commands.insertContent(safeHtml(text));
          return true;
        },
        drop(_view, event) {
          event.preventDefault();
          return true;
        },
      },
    },
  });
  return editor;
}
