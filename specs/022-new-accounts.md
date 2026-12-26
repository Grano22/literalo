# 022 New accounts

Status — Implemented

## Request

Add a new account in the settings. Add a gear icon for the Settings.

## Who and why

The administrator adds people directly. Before, people could only register themselves, and only while email delivery was set up.

## Acceptance criteria

- [x] Settings → Accounts has a "New account" button next to "New service account". Only the administrator sees it, and the server refuses everyone else, also while the administrator acts as another person.
- [x] The administrator enters a name and an email address. An address that is already used is reported.
- [x] The administrator gets a link to send to the person, who chooses a password with it. It works once, for three days, and is shown only at that moment. Email delivery is not needed.
- [x] The list marks people who have not chosen a password yet and offers a new link for them. It never replaces an existing password.
- [x] The Settings button shows a gear icon next to its label.

## Decisions and open questions

- The administrator never sees or sets the password.
- The address counts as verified, because the administrator vouches for it.
- The link opens the installation that created it. With account sync, the account itself reaches the other installations.
- A new link does not cancel an earlier unused link before it expires.
- Accounts of people cannot be removed yet.

## Verification

`npm run check` and `tests/agents.mjs`, which creates a person in Chrome, opens the link, chooses a password, signs in, and checks reuse, duplicates and access. The screen was reviewed.
