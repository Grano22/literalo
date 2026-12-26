# 015 Admin settings page

Status — Implemented

## Request

Separate administrator settings from the user's own settings. Clicking the user opens that user's settings. Give Admin settings its own page with modern left tabs, and improve the checkbox design with the existing CSS library.

## Acceptance criteria

- [x] The header shows the signed-in user's name. Clicking it opens Account settings with passkeys, password, service accounts and sign out.
- [x] Administrators also see an Admin settings button. It opens a full page with Email delivery, Email outbox and External sync tabs on the left. The tabs move above the panel on narrow screens and support arrow, Home and End keys.
- [x] Account settings contain no administrator settings. Members see no Admin settings button, and the server keeps rejecting their requests.
- [x] Checkboxes share one Tailwind Forms style. On/off settings use a switch.

## Decisions

Service accounts stay with the user because each credential belongs to the account that issued it. Managing other users' accounts is outside this request. shadcn targets React, so the controls stay on Tailwind and Tailwind Forms. The app shell passes the email panels into the page, which keeps the slice boundaries from spec 009.

## Verification

Passed `npm run check`, the Chrome smoke test (tabs, keyboard, page separation and a 375 px viewport), the account suite (member visibility) and the standalone test.
