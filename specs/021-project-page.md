# 021 Project page

Status — Implemented

## Request

Replace the Edit button of the Project Portfolio with a dedicated, better-looking section. Every input is edited in its place, with a placeholder, so everything stays on the same page and not in a modal.

## Who and why

People who open a project to read it or to change one value. Before, reading showed a plain list, and every change opened a dialog with all fields. Creating a project still uses the dialog, because the request is about the portfolio.

## Acceptance criteria

- [x] The page shows a header with logo, name, description and tags, followed by releases, brand, details, locations and history. On narrow screens the columns stack.
- [x] Every value is edited where it stands. Empty values show a placeholder that differs from entered text. There is no Edit button for projects, also not on the dashboard.
- [x] A value saves when the person presses Enter or leaves the field. Escape restores it. Long texts keep Enter for new lines.
- [x] A message confirms each save and offers Undo, also for removed files.
- [x] Quick edits of several fields do not lose each other. Changes others make to other fields stay.
- [x] When someone else changed the same field, the person sees the other value and decides. A failed save keeps the text and can be repeated.
- [x] The name cannot be empty. The style guide is edited in place with its own Save, because its rows are only valid together.
- [x] All fields have unique labels and work with the keyboard.

## Decisions and open questions

- Fields save by themselves instead of a Save button for each. Undo covers mistakes.
- Each save sends the whole record, including its files, as before.
- The owner picker, style guide rows and file lists are shared with the dialog. A closed dialog renders nothing, so labels stay unique.
- An owner that is no longer available is shown and must be removed by the person. The dialog used to remove it silently.

## Verification

Passed `npm run check` and the Chrome smoke test, which edits, undoes, conflicts, fails and repeats saves and checks both screen widths. Screenshots of the empty, filled, editing and phone states were reviewed.

## Learned

Tests must wait for the stored value, not for a message that an earlier save may have left.
