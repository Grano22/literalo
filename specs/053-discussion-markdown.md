# 053 Discussion Markdown

Threads and replies support Markdown with a preview while composing. Open a thread to read it and reply inline. Keep the existing reply attachments and ticket creation action.

Raw HTML is displayed as text, external images are disabled, and only HTTP and HTTPS links are rendered as links. Existing records keep their original text and storage format.

## Verification

The focused Chrome smoke test covers thread preview, list formatting, permitted and blocked links, blocked images and raw HTML, inline replies and persistence after reload. Run `SMOKE_DISCUSSIONS_ONLY=1 npm test` or run that mode directly against a built Angular frontend.

## Editor modes

The thread and reply editors share one Markdown draft across two editing modes. Raw mode highlights Markdown markers while preserving native textarea editing. Toolbar mode inserts formatting at the current selection. Preview remains available in either mode.

Verified in Chrome that toolbar formatting preserves the selection, Raw Markdown highlights syntax and aligns with the editable textarea, and switching modes preserves the draft. The preview and saved rendering continue to use the same safe renderer.

## Integrated editor

Use one icon toolbar, with Raw, Visual and Split modes. Raw uses parser-based highlighting. Visual is an editable Markdown document, and Split keeps both panes editable and synchronized. Switching views preserves source until an actual visual edit serializes the document.

The editor uses MIT-licensed Lezer and Tiptap. The visual bundle loads on demand from Literalo. Visual edits can normalize Markdown syntax through serialization. The Chrome smoke test checks actual token color, toolbar formatting, synchronized Split edits, safe paste, and persisted replies. `npm run check` passed.

## Rich Markdown content

Support fenced code highlighting for all bundled Highlight.js grammars and aliases. Unknown grammars display as plain code. Keep nested lists and tables editable. Generate a collapsible table of contents from headings with unique section anchors and smooth scrolling when motion is enabled. Render GitHub-style NOTE, TIP, IMPORTANT, WARNING and CAUTION alerts. Keep links scoped to the current post for fragment navigation.

The TOC is collapsed by default and opens through its *Table of contents* control. Repeated heading names receive numbered anchors. The focused browser test covers code colors in Raw, Visual and the saved thread, nested lists, tables, duplicate-heading navigation, safe links, and GitHub-style alerts after a visual edit.
