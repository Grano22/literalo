# 030 Dashboard search

Status — Implemented, browser verification pending

## Request

Add field filtering to Tickets and let list pages combine searches, highlighting each search's matches in a different color.

## Who and why

People searching project records want to narrow results by ticket fields and spot several search terms at once.

## Acceptance criteria

- [ ] Ticket lists have the existing field selector and can search within a selected ticket field.
- [ ] Projects, Features, Tickets and Discussions lists allow up to five simultaneous search terms; a record is included when any term matches.
- [ ] Each term highlights its matches in a distinct color in visible list-card text.
- [ ] Adding, removing or clearing searches updates matches and highlights immediately; navigating to a new page clears them.
- [ ] Existing discussion thread filters and ticket board/list behavior continue to work.

## Decisions and open questions

OR matching is used so a person can find records matching any of several terms. Five searches are supported to give each term a distinct, reusable color. The Project Portfolio and individual record pages are not list pages and retain their existing behavior.

## Verification

npm run check passed. Full browser smoke verification is pending.
