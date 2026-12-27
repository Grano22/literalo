# 065 Abandoned and canceled tickets

Status — Implemented

## Request

"add also abandoned ticket status and canceled but no need to display them on the board"

## Who and why

People who decide against a ticket and want to keep why, without another column on the board.

## Acceptance criteria

- [x] A ticket can be Abandoned, when work began and was given up, or Canceled, when it was decided not to do it.
- [x] The board has no columns for them. A line above it says how many are left out and leads to the list, which shows all.
- [x] On its page, a ticket is closed as Archived, Abandoned or Canceled, and can be opened again. The page says what the status means.
- [x] They do not count in the progress of a feature, so a feature can be finished.
- [x] Agents can set and find them through MCP, and the skills say when to use them.
- [x] Spec sync treats them like archived tickets: they get no new task, and nothing is ticked.

## Decisions and open questions

- Archived keeps its column, as before.
- Tickets are moved there with the status menu, because the board has no place to drop them.
- An installation with 0.1.0 does not know the new names. Update all installations that sync with each other.

## Verification

- `ticket-smoke.mjs`: each way to close a ticket, and opening it again.
- `board-smoke.mjs`: the columns, a canceled ticket leaves the board, is in the list and comes back.
- `tests/spec-sync.test.mjs`: no tasks for dropped tickets.
- `tests/tickets.test.mjs`: the names are accepted, others are not.

## Learned

- The position in the list of statuses was used as progress in mind maps. The stages are a list of their own now.
