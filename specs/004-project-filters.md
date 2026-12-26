# 004 Project dashboard filters

Status — Implemented

## Request

Add field filters to the Projects dashboard.

## Acceptance criteria

- [x] The Projects dashboard offers a field selector for project fields and a search input.
- [x] Selecting a field searches only that field; selecting All fields searches the project title, ID and field values.
- [x] Clearing the search restores matching projects.

## Decisions and open questions

Use the existing field-filter and search controls; project fields come from the shared Project field definitions.

## Verification

Passed `npm test` (build and browser smoke test) and `npm run check`.
