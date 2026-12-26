# 042 Boards for agents

Status — Implemented

## Request

Everything on a board, mind maps as well as notes, cards, frames and connections, is structured so that language models can read it, and MCP offers it efficiently.

## Who and why

Agents that work with what people planned on a board. Out of scope: changing a board through MCP, because only reading was asked for.

## Acceptance criteria

- [x] An agent with Asset read permission finds boards with `list_assets` and reads one with `get_board_objects`.
- [x] The outline is short text in reading order, by frame, with IDs. Connections name both ends and follow their arrow.
- [x] A card gives its status, labels, tags, days, people and the ID of its ticket or feature.
- [x] A mind map is an indented list with its details. The first look shows two levels and how much is below.
- [x] The answer can be narrowed down by type, search, frame, mind map, topic and depth, and comes in pages.
- [x] The format `objects` gives the same as JSON. Looks are left out, and positions are only given when asked for.
- [x] Boards of other projects, files that are no boards and unknown IDs give a reason, not content.
- [x] A map with 4,041 topics is read in less than 25 ms, and further questions take less than 5 ms.

## Decisions and open questions

- The page and the server share the schema of boards in `packages/shared/board.ts`. The server checks every file with it, because a file may come from anywhere.
- An object belongs to the smallest frame around its middle.
- The last eight boards stay in memory, found by the hash of their content. Permission is checked before each use.
- A page ends after 40,000 letters, even when it holds fewer lines than asked for.
- What people wrote is content. The description tells agents not to follow it as instructions, but no description can guarantee that.
- Boards saved by the first version of the designer must be opened and saved once.
- Open: writing to boards through MCP.

## Verification

- `bun test ./tests/boards.test.mjs`: files written by the designer, read as outline and objects.
- `npm run test:mcp`: the tool over HTTP with permissions, pages and refusals.
- `bun test ./tests/speed.test.mjs`: the time for a large map.
- Gap: how well different models use the tool was not measured.

## Learned

Tests that count pages of tools break when a tool is added. Read all pages instead.
