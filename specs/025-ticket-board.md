# 025 Ticket board: drag and copy

Status — Implemented

## Request

In the board view, tickets can be dragged between sections. The fields of a ticket look special, have a copy icon and their text can be selected. Holding a ticket outside of its fields drags it.

## Who and why

People who plan on the board and paste ticket texts into other tools, such as the prompt of an agent. Ordering tickets inside a section is out of scope.

## Acceptance criteria

- [x] Dragging a ticket to another section changes its status. The section under the pointer is highlighted, a message confirms the move, and it can be undone.
- [x] Each field of a ticket is a box with a label and a copy button that copies the whole text and confirms it. The ticket ID can be copied too.
- [x] Dragging inside a field selects its text and does not move the ticket. Holding the ticket anywhere else moves it.
- [x] Long fields scroll inside their box on the board, so tickets stay short.
- [x] The status menu stays, for the keyboard and for touch screens.

## Decisions and open questions

- Dragging uses the browser's own drag and drop, without a library. It does not work with touch.
- If the browser refuses access to the clipboard, the text is selected so it can be copied by hand.
- The list view shows the same boxes and has no dragging.

## Verification

`npm run check` and the Chrome smoke test: drags a ticket, drops it on its own section, selects text inside a field, copies a field and the ID, and undoes a move. Screenshots were reviewed.
