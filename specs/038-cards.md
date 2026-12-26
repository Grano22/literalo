# 038 Cards on the board

Status — Implemented

## Request

Cards as in Miro can be added to the board: with custom content, for a feature, for a task and for a story, the last two in ticket mode. They show tags, labels, status, from and to, assignee and owner. A link can be inserted, also on sticky notes. Cards have a fill color and a border with style and color.

## Who and why

Product managers who plan on the board and want to see the work itself there, not only sticky notes about it.

## Acceptance criteria

- [x] A card tool places a card of four kinds: custom, feature, task and story. The kind can be changed later.
- [x] A card shows a title, a text, labels with colors, tags, a status, a time from – to, an assignee and an owner. What is empty takes no room.
- [x] Tasks and stories are in ticket mode: they have the statuses of tickets, and can be connected to a ticket or create one.
- [x] A feature card can be connected to a feature or create one.
- [x] A connected card follows its record: a changed title or status shows on the board. Its status can be changed from the card, which changes the ticket. A deleted record leaves the card as it was.
- [x] Tickets and features of the project can be put on the board from a list.
- [x] A link can be added to cards, sticky notes and other objects. A sign on the object opens it in a new tab, and so does a button for people who use the keyboard.
- [x] Only web addresses are accepted. Others, such as scripts, never get into the board.
- [x] Cards and sticky notes have a fill color and a border with color, width and pattern, or none.
- [x] The saved picture shows cards, links and borders, and all can be edited again.

## Decisions and open questions

- Tasks and stories are both tickets. Tickets have no type, so the board alone knows which one a card is.
- Tickets have no assignee, owner, dates, labels or tags. A card keeps these itself, also when it is connected. Changed in [039](039-ticket-people-and-times.md): tickets have all of them but labels.
- Assignee and owner are names. Accounts are suggested, but teams and people without an account can be entered. Only the name is stored, because pictures are downloaded and shared.
- The text of a connected ticket stays in the ticket. The card has a text of its own.

## Design

- `cards.ts` turns a card into the same plain tree that interface components are made of, so the browser lays it out and the saved picture holds it as HTML.
- A connected card stores the ID of its record and what that said when the board was saved. The board shows the record as it is now, without a step to undo.
- `address.ts` is the only place that decides what a link may be. The board file is checked with it as well, so a changed file cannot bring in a script.
- A border lies inside the card and never moves its words.

## Verification

`npm run check`, `tests/cards.test.mjs` (unsafe addresses, a full card saved and opened again, words that stay words, empty fields, times, borders of notes) and the Chrome smoke test (`checkCards` in `drawing-smoke.mjs`: all fields, wrong dates and addresses, fill and border, opening a link by its sign and by the toolbar, creating a ticket from a story, changing its status, a title changed by somebody else, tickets from the list, link and border of a sticky note, and the saved picture). Safari and Firefox were not tested.

Angular adds an inline style for the fields of its signal forms, which our content security policy blocks. The forms work without it. The browser console shows a message, as it does for the forms in the settings.
