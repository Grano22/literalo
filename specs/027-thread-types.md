# 027 Thread types

Status — Implemented

## Request

Discussions need different types of threads. The default can be gray, the others have an icon: feature proposal, issue, migration consideration, market analysis and technology research.

## Who and why

People and agents who scan the discussions for one kind of topic, for example all open proposals.

## Acceptance criteria

- [x] A thread has one of six types: General, Feature proposal, Issue, Migration consideration, Market analysis or Technology research. Each has its own icon, color and name, so color is never the only sign.
- [x] General is gray and the default. Existing discussions count as General.
- [x] The type is chosen when a thread is created and can be changed later.
- [x] The list can be narrowed to one type, with the number of threads of each.
- [x] Agents set and filter the type. Unknown types are refused with the list of valid ones.

## Decisions and open questions

- The types are fixed. Decide whether projects need their own.
- The type does not change what a thread can do. A proposal could later become a feature directly.
- Installations with an older version refuse threads with a type. Update all of them.

## Verification

`npm run check`, the Chrome smoke test (`thread-smoke.mjs`: default, keyboard choice, change, filter), `tests/agents.mjs` (refused and valid types, filter) and the MCP, accounts, sync, account sync and recovery suites. Screenshots of the list and the dialog were reviewed.
