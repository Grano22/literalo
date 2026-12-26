# 017 Account sync and avatars

Status — Implemented

## Request

Sync accounts through the external database, including passkeys and other sign-in data. If an administrator is already set up there, fetch it first and treat this installation as set up. Let users upload an avatar.

## Acceptance criteria

- [x] With `accountsKey` in the global sync target, verified users, password hashes, passkeys, linked providers, service accounts and avatars replicate both ways.
- [x] A new installation fetches the external administrator before first-run setup and starts as set up. Records owned by an unused local placeholder move to that administrator.
- [x] Account records are encrypted and authenticated before they leave the installation. A wrong key stops the first start with a clear message.
- [x] Removing a passkey or revoking a service account cannot be undone by a stale replica. A replicated password change ends that user's sessions on the other installations.
- [x] Replication sends no duplicate account emails.
- [x] Two installations with different administrators are not merged. Admin settings shows the reason.
- [x] Users can upload, replace and remove an avatar in Account settings. The header shows it.

## Decisions

- Sessions, verification and reset links, rate limits and OAuth tokens stay local. OAuth tokens are encrypted with an installation secret and are not needed for sign-in.
- The external table keeps only the latest version of each record, so replaced password hashes do not accumulate. The record position is authenticated to stop older versions from being replayed.
- A change made after seeing the current external version wins. Concurrent edits resolve by time. Deletions always win.
- The first start needs the external database when `accountsKey` is set. Later starts work offline.
- The browser crops avatars to 256 pixels and re-encodes them, which removes photo metadata. The server accepts WebP, PNG or JPEG up to 256 KiB.

## Remaining gaps

- Workspace sync still covers the administrator's projects only. Members can sign in on every installation, but their own projects stay where they were created.
- The key cannot be rotated in place. Use a new namespace with a new key.
- Passkeys work on another computer only when the passkey itself is available there, for example through a synced password manager.
- If the same email registers separately on two installations before they sync, each keeps its own account. Admin settings counts these.
- Resolving concurrent edits by time assumes reasonably accurate clocks.

## Verification

`task test:sync` runs `tests/account-sync.mjs` against PostgreSQL. It covers encrypted publishing, adopting the administrator, sessions, passkeys, service accounts, avatars, stale offline edits, placeholder handover, separate administrators, wrong keys, an unavailable database and swapped records. The Chrome smoke test covers avatar upload, a rejected file and key generation.
