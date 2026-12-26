# 026 Ticket page

Status — Implemented

## Request

Give tickets a page with a layout similar to Jira, but different enough to be its own. Add a button to view a ticket.

## Who and why

People who work on one ticket at a time and need its texts, its stage and the talk about it in one place, and agents that report progress there. Attachments of tickets themselves, assignees and work logs are out of scope.

## Acceptance criteria

- [x] Every ticket on the board, in the list and on a feature page leads to its page with "View" or its name. The page replaces the edit dialog for tickets.
- [x] A stage track shows all statuses in order, which are done and which is current. One button moves the ticket to the next stage, each stage can be chosen, and a ticket can be archived and reopened.
- [x] The texts are edited in their place, with placeholder, undo and conflict handling, and each has a copy button.
- [x] A side column holds feature, readiness, release, the discussion it came from and its authors. On narrow screens it follows the texts.
- [x] People and agents comment on a ticket, with an optional file, without a dialog. The text stays when sending fails.

## Decisions and open questions

- The arrangement of texts beside details is common to trackers. The stage track, names, icons and styles are our own. Nothing is copied from Jira. This is a design decision and no legal advice.
- Comments cannot be edited or removed on the page, as in discussions. They show no time, because records do not store one.
- Installations with an older version cannot show comments of tickets. Update all of them.

## Verification

`npm run check`, the Chrome smoke test (`ticket-smoke.mjs`: stages, archive, texts, a lost answer to a comment, phone width; `board-smoke.mjs`: dragging by the name), `tests/agents.mjs` (comments on tickets, permissions) and the MCP, accounts, sync and account sync suites. Screenshots of the page, a phone and the board were reviewed.
