# 060 Locked documents

Status — Implemented

## Request

"add possibility to unlock password protected pdfs". Before, only the reader on the page of an asset asked for a password. On a board such a PDF was refused.

## Who and why

People who put contracts, offers or statements with a password on a board. Out of scope: storing a file again without its password.

## Acceptance criteria

- [x] Given a PDF with a password, when it is added to a board, a dialog asks for the password, again when it is wrong, and then places the document.
- [x] When the dialog is cancelled, nothing is placed and a message tells why.
- [x] Once unlocked, everything works as with any other document: turning, contents, extracting, reading and presenting.
- [x] The password is entered once. It counts for the asset and for boards until the page is loaded again or somebody signs out.
- [x] A board that is opened without the password shows a lock in place of the page, and "Enter password" in the toolbar.
- [x] A presentation asks for the password when it comes to a locked document.
- [x] The saved illustration shows a lock and never the content of a protected page.

## Decisions and open questions

- Passwords stay in the memory of the page. They are not stored, sent, logged or part of a board.
- An illustration is a file that everybody in the project can open, and so can agents. A picture of the page in it would undo the password. So it holds a lock.
- Files that open without a password and only limit printing or copying are no locked documents here.

## Verification

- `node tests/board-documents.mjs`: adding with cancel, a wrong and the right password, turning, the saved file without the page, the lock after a reload, unlocking from the toolbar, and a presentation.
- `node tests/documents.mjs`: the reader asks once and not again when the asset is opened a second time.

## Learned

- What is drawn from a protected file is as secret as the file. Look at every place that keeps a picture of it.
