# 008 Project owner

Status — Implemented

## Request

Add a project Owner field that searches existing accounts as the user types. A project may only store the ID of an existing, verified account; typed search text is not an owner.

## Acceptance criteria

- [x] Project editors provide a keyboard-accessible owner typeahead with a roughly 250 ms debounce and bounded, safe account suggestions.
- [x] Only signed-in users can search accounts; suggestions and selected-owner lookups contain only verified accounts' IDs, names and email addresses.
- [x] Selecting an account stores its stable account ID. Typing or clearing text cannot create an owner value.
- [x] When Owner is set, the server rejects nonexistent, unverified or arbitrary account IDs.
- [x] A selected owner's readable name and email are shown in the editor and project cards.

## Decisions and open questions

Owner is optional because the request does not say that every project must have an owner. The field stores the account ID in the existing project data record. Existing verified BetterAuth users, including the administrator, are eligible. Search is limited to 10 matches; exact account lookups are limited to 20 requested IDs per call. Account lookup is owned by the accounts slice; project validation, picker behavior and its styles stay in the workspace slice.

## Verification

Passed `npm test` (Angular build and Playwright smoke, including the debounce delay, safe result fields, keyboard selection, unselected-query behavior and rejection of an arbitrary owner ID) and `npm run check` (`tsc --noEmit`).

The first commit for this spec (`7af5ed8`) omitted the picker template, so the editor had no Owner field. The template is now included. The smoke test also covers clearing an owner, selecting one by pointer and reopening a saved project. Passed `npm test`, `npm run test:mcp`, `task test:accounts`, `task test:sync` and `task test:binary`.
