# 016 Localization

Status — Implemented for the browser interface, English only

## Request

Use i18n throughout the interface, as AGENTS.md requires.

## Acceptance criteria

- [x] Template text, accessible names, hints and messages use Angular i18n or `$localize`.
- [x] Stored values such as statuses and field names stay in English. `features/workspace/web/labels.ts` supplies their display text.
- [x] `npm run check` fails on unmarked interface text or a stored value without a label.
- [x] `npm run i18n:extract` writes the source catalog to `locales/messages.xlf`.

## Remaining gaps

- No second language has been chosen, so there is no translation or language switch yet.
- Email templates and the server's own messages are English.
- The check recognizes sentences and messages in TypeScript by their shape. A short label assigned in code can still slip through.
- Interpolated i18n attributes were missing from the rendered page with Angular 22.3.4. Compose those names with `$localize`. The check rejects the attribute form.

## Verification

Passed `npm run check`, extraction and the browser, account and standalone suites.
