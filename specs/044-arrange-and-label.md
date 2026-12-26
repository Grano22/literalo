# 044 Arrange, label and cluster objects

Status — Implemented

## Request

When several objects are chosen, tools to align and group them. Labels on objects. Clusters by color, font, author, label and fragments of text. An option to show the author.

## Who and why

People who sort many notes after a brainstorming, and agents that read the result.

## Acceptance criteria

- [x] With several objects chosen, one menu aligns them left, centered, right, top, middle and bottom, makes equal gaps from three objects on, and puts them in a grid.
- [x] A group is aligned, spaced and clustered as one object. When only one group is chosen, its members are arranged.
- [x] A group and more objects can be grouped again, and groups can be dissolved.
- [x] Every object can have labels with colors. Labels that are on the board already are offered. They can be put on and taken off many objects at once.
- [x] Labels of a note lie in it below its text, which gets smaller. Those of other objects lie below them.
- [x] New objects keep who added them. A button shows or hides the author on the chosen objects.
- [x] Chosen objects can be clustered by color, font, author, label or fragments of text. Each cluster can get a frame with its name. Clustering again replaces those frames.
- [x] Each of these is one step that can be undone.
- [x] Agents get labels and authors with the objects, and can search for them.

## Decisions and open questions

- Objects that were drawn before have no author, because guessing one would be wrong. They form a cluster of their own.
- A copy belongs to the person who made it.
- An object with several labels goes to the cluster of its first one.
- Mind maps have labels on their topics, so the map itself has none.

## Verification

- `bun test ./tests/arrange.test.mjs`: groups and frames as units, clusters without overlaps, replaced frames, authors of copies, places of labels, saved files.
- `bun test ./tests/boards.test.mjs`: labels and authors for agents.
- `npm test`: labels, authors, clusters, alignment and groups by their buttons in Chrome. Screenshots of each menu were looked at.
- Gaps: only Chrome.

## Learned

Aligning and grouping were there before, but were not found. Tools need a clear picture, and their menus an order that people know.
