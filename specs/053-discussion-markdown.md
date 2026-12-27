# 053 Discussion Markdown

Threads and replies support Markdown with a preview while composing. Open a thread to read it and reply inline. Keep the existing reply attachments and ticket creation action.

Raw HTML is displayed as text, external images are disabled, and only HTTP and HTTPS links are rendered as links. Existing records keep their original text and storage format.

## Verification

The focused Chrome smoke test covers thread preview, list formatting, permitted and blocked links, blocked images and raw HTML, inline replies and persistence after reload. Run `SMOKE_DISCUSSIONS_ONLY=1 npm test` or run that mode directly against a built Angular frontend.
