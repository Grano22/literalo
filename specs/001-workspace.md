# 001 Local workspace

Status — Implemented baseline

## Request

Support local product management across the five dashboards in [design.md](../design.md).

## Acceptance criteria

- [x] Creating a project opens its portfolio and enables its dashboards.
- [x] Saving a feature with restricted availability updates a second open tab.
- [x] A discussion accepts replies with attachments and can become a draft ticket containing reply text.
- [x] Moving a ticket updates its board column. Undo restores the previous status.
- [x] The latest saved ticket survives a server restart. Unauthenticated event streams are denied.

## Decisions and open questions

This describes the tested initial release. See [open decisions](../to_decide.md) for limitations and deferred scope.

## Verification

Run `npm test` with Chrome installed. The baseline passed in smoke.mjs.
