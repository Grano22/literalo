# 045 Reactions on the board

Status — Implemented

## Request

Emojis can be added to objects. Other users and language models can add one to them.

## Who and why

People and agents who say what they think of an idea without changing it.

## Acceptance criteria

- [x] An emoji can be added to one or many objects. It is shown below them with the number of people and agents who chose it.
- [x] A click on it adds or takes back the own one. The own ones look different.
- [x] A menu tells who chose which emoji, also for people who do not see the board.
- [x] Agents with permission to write assets can add and take back emojis, and get them when they read the board.
- [x] Reactions of others appear on an open board without a reload, and never conflict with a drawing that is being saved.
- [x] Nobody can react in the name of others.

## Decisions and open questions

- Reactions belong to the record of the board and not to the drawing. So they need no saved drawing, cannot be undone with it, and are not in the exported picture.
- Reactions to objects that are not saved yet wait until the board is saved.
- Workspaces belong to one account. Others are its agents and administrators who act for it.

## Verification

- `bun test ./tests/arrange.test.mjs`: places and clicks, waiting reactions, a second click before the answer, a failed request.
- `node tests/mcp.mjs`: a person and an agent react to the same object, missing permission, unknown objects, wrong emojis, repeated requests, and a record that is saved with forged reactions.
- `npm test`: reacting to several notes, taking one back on the board, and saving, in Chrome.
- An agent's reaction appeared on an open board within a second, looked at in screenshots.
- `tests/speed.test.mjs`: limits for clustering and reactions with 4000 notes.
- Gaps: only Chrome. Emojis look like those of the operating system.

## Learned

What others add to a drawing should not be part of its file, because then it would conflict with every save.
