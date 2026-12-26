# 015 Settings page

Status — Implemented

## Request

Separate administrator settings from the user's own settings. Clicking the user opens that user's settings. Give administrator settings their own page with modern left tabs, and improve the checkbox design with the existing CSS library.

Later change: managing accounts, including service accounts and agent self-registration, belongs in tabs on the settings page, not in the user's own section.

## Acceptance criteria

- [x] The header shows the signed-in user's name. Clicking it opens Account settings with the avatar, passkeys, password and sign out.
- [x] Every user sees a Settings button. It opens a full page with a Service accounts tab. Administrators also get Email delivery, Email outbox and External sync tabs on the left. The tabs move above the panel on narrow screens and support arrow, Home and End keys.
- [x] Account settings contain no administrator settings. Members see no administrator tabs, and the server keeps rejecting their requests.
- [x] Checkboxes share one Tailwind Forms style. On/off settings use a switch.

## Decisions

Each user manages only the service accounts they issued. Managing other users' accounts is outside this request. shadcn targets React, so the controls stay on Tailwind and Tailwind Forms. The app shell passes the email panels into the page, which keeps the slice boundaries from spec 009.

## Verification

Passed `npm run check`, the Chrome smoke test (tabs, keyboard, page separation, service accounts and a 375 px viewport), the account suite (member visibility) and the standalone test.
