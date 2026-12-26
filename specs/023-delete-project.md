# 023 Delete a project

Status — Implemented

## Request

Make it possible to remove a product. The person retypes its name to confirm. It is a separate permission for accounts.

## Who and why

People who want to get rid of a finished or mistaken project, and agents that are explicitly allowed to do so. Deleting single features, tickets or discussions is out of scope.

## Acceptance criteria

- [x] The project page ends with a "Delete project" section. It says how many features, tickets and discussions go with it and that this cannot be undone.
- [x] The button stays disabled until the exact name is entered. The server compares the name too.
- [x] The project disappears with its features, tickets, discussions and comments. Nothing can be added to it afterwards.
- [x] Service accounts and agents need the permission "Delete projects with everything in them". It is off by default, and write access does not include it.
- [x] Agents use `delete_project` with the exact name. The tool tells them to ask the user first, and refusals say what is wrong.
- [x] With external sync the deletion reaches every installation. An edit made offline before cannot bring the project back.

## Decisions and open questions

- People can always delete projects in their own workspace. The permission is for service accounts and agents.
- An empty record with the ID, type, place, author and time order stays, so sync cannot restore the project. Earlier contents are removed from the request history and from the external sync log.
- Uploaded files stay in the S3 bucket and in the local file cache, because other records may use the same file. Decide on cleaning them up.
- Backups and recovery files made before the deletion still contain the project.
- Installations with an older version show the empty records as "Deleted". Update all of them.

## Verification

`npm run check`, `tests/agents.mjs` (permission, wrong name, contents, page), `tests/account-sync.mjs` (two installations, external log, offline edit with a higher revision), and the smoke, accounts, MCP, sync, recovery and unit suites. The screen was reviewed.
