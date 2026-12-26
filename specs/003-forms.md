# 003 Form design

Status — Implemented

## Request

Use Tailwind and a CSS library to improve textareas and selects and mark required fields.

## Acceptance criteria

- [x] Editors use compact short fields, roomy resizable long fields and consistent selects with visible focus.
- [x] Name, comment and ticket status are visibly and programmatically required. Whitespace alone cannot be saved.
- [x] Dialogs fit narrow screens, with reachable actions. Search, filters and board controls share the form styling.

## Decisions and verification

Use Tailwind Forms with native controls to retain keyboard and mobile behavior. Preserve existing validation and the Draft default. Check desktop and mobile layouts in Chrome and run the standalone workflow.

Passed npm test and task test:binary. Chrome verified the desktop and 375 px layouts, blank-name protection and required controls. Visually inspected both layouts.
