# 018 Member project sync

Status — Implemented

## Request

Sync every user's projects through the external database, not only the administrator's.

## Acceptance criteria

- [x] With account sync enabled, records and attachments of all users replicate both ways and stay in their owner's workspace.
- [x] A member cannot read or overwrite another user's records through sync, even by reusing a record ID.
- [x] Without account sync, only the administrator's records replicate, because other user IDs differ between installations.
- [x] An installation refused by account sync publishes no member records.
- [x] Older Literalo versions sharing the database never see member records.

## Decisions

Member records use their own stream inside the namespace. Project overrides apply to the administrator's projects only. Project data is not encrypted in the external database, so whoever operates it can read it.

## Verification

`task test:sync` runs `tests/account-sync.mjs`, which covers both directions, two users with the same record ID, isolation and a refused installation, and `tests/sync.mjs` for administrator sync without accounts.
