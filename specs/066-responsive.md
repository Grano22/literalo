# 066 Small screens

Status — Implemented

## Request

"ensure everything is responsive enough, improve responsiveness"

## Who and why

People who look at Literalo on a phone, on a tablet or in a narrow window.

## Acceptance criteria

- [x] Every page, dialog and settings tab fits from 320 to 1440 pixels. Nothing is outside of the screen or cut off.
- [x] The header has one line, or two on phones, so the page begins near the top, also on a phone on its side.
- [x] Buttons, links and fields are at least 24 pixels large on small screens, as WCAG 2.2 AA asks.
- [x] The board editor has its bar in one line on tablets and in two on phones, and all tools can be reached on a phone on its side.
- [x] On phones, the sections of the ticket board snap into place while swiping.

## Decisions and open questions

- The menu scrolls sideways on phones and shows the open page, instead of hiding behind a button.
- Settings and the account show only their icons below 1000 pixels. Their names stay for screen readers.
- Colors for hovering are only used with a pointer that can hover.
- Not part of this: dragging tickets with a finger. The status menu does the same.

## Verification

- `node tests/responsive.mjs` opens 25 pages and dialogs at 6 sizes and fails when something does not fit. `SHOTS=<folder>` keeps pictures, which were looked at.
- Before: a header of 230 pixels on phones, and tools of 10 pixels height on a phone on its side.

Gaps: only Chrome, and not tried on a real phone.

## Learned

- Checking for sideways scrolling is not enough. All pages passed it while a phone on its side showed only the header.
