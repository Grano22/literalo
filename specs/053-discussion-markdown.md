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
