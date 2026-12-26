# 039 People and times on tickets, connected cards

Status — Implemented

## Request

Tickets get an assignee, an owner, dates and tags of their own. A card on the board can be filled in from its ticket and can be detached from it again. A connected card shows a clear symbol.

## Who and why

People who plan on the board and work on the ticket page need the same facts in both places.

## Acceptance criteria

- [x] A ticket has the fields Assignee, Owner, From, To and Tags. They can be edited on its page, in the dialog and by agents.
- [x] From and To are days, and To is not before From.
- [x] Connecting a card fills it in from the ticket. Its title comes from the ticket, and changes of status, people, times and tags on the card change the ticket.
- [x] A connected card shows a chain and the number of its ticket or feature. Other cards do not.
- [x] A card can be detached in its dialog and on the board. It keeps what it says and no longer follows or changes the ticket.

## Decisions and open questions

- Assignee and Owner of a ticket are names, so teams and agents fit as well. The Owner of a project stays an account. Decide whether tickets should name accounts once people want a list of their own work.
- Labels with colors and the text of a card stay on the card.
- The text of a card starts with that of the ticket when the card has none.
- A card whose ticket was deleted loses the chain and keeps its last values.
- Installations of an older version refuse tickets with the new fields. Update them together when they sync.

## Verification

`npm run check`, `tests/cards.test.mjs`, `tests/mcp.mjs` and the Chrome smoke test (`checkCards` and `checkTicket`).
