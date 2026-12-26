# 024 Feature page and history

Status — Implemented

## Request

Give list entries of features a View option that opens a dedicated page, like the project portfolio. Inside the page no edit modal is needed. Improve the list entries. Connect tickets with a feature. Add the last change as a git hash. Keep points of history when a feature changes, shown as a vertical timeline, so people see when and how often it changed. Besides editing the current state, allow to patch the feature with a new state.

## Who and why

People who follow what a feature is today and how it got there, and agents that report what they shipped. Pages for tickets and discussions are out of scope.

## Acceptance criteria

- [x] Each entry in the feature list shows name, version, state, description, tags, ticket progress and the last change, and has a View button. There is no Edit button for features.
- [x] The feature page shows all values. Each is edited in its place, with a placeholder, undo and conflict handling like on the project page.
- [x] "Record a change" takes a new state, a git commit and a note. It updates only what differs and adds one point to the history. Editing in place corrects the current state and adds no point.
- [x] The history is a vertical timeline, newest first. Each point shows when, who, the commit, the note, the old and new values, and the time since the point before. A summary and a chart of the last twelve months show how often the feature changes.
- [x] The last change is a git commit hash. Other text is refused. It links to the commit when the project has a GitHub or GitLab location.
- [x] A ticket can be connected to one feature of the same project, from the feature page or the ticket editor. The feature page lists its tickets, connects, disconnects and creates them. Tickets show their feature and lead to it.
- [x] Agents record changes with `patch_feature` and connect tickets with the field Feature. Refusals say what is wrong.
- [x] Nobody can rewrite the history by saving a record. Points added on two installations while offline are both kept.

## Decisions and open questions

- The server sets the time and author of a point. Features from before have no points until their next recorded change. Decide whether past changes may be added with their own date.
- Points cannot be edited or removed. A mistake is corrected by another change.
- Features got a Description, because their page would not say what they do.
- "Mentioned in" and "Developed in" stay as free text next to connected tickets.
- Installations with an older version refuse records with the new fields. Update all of them.

## Verification

`npm run check`, `tests/history.test.mjs` (order, intervals, months), the Chrome smoke test (view, edit, record, refuse, connect, phone width), `tests/agents.mjs` (`patch_feature`, repeated calls, refusals), `tests/account-sync.mjs` (points added on two installations at once), and the accounts, MCP, sync and recovery suites. Screenshots with a year of history were reviewed.

## Learned

Tests in the web folder may not import Bun, so unit tests of browser code live in `tests/`.
