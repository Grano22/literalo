# 040 Mind maps

Status — Implemented

## Request

A mind map tool on the board with everything an advanced mind mapping program offers, looking nice and with its own names and drawings. XMind files can be opened and saved. The content must be easy to read for agents later.

## Who and why

People who think, plan and present with mind maps, next to their other boards, tickets and features. Agents that work with what was decided there.

## Acceptance criteria

- [x] A map can be started empty, from a template, from an indented text, from a file or from the features and tickets of the project.
- [x] Topics are added, written, moved between levels, reordered, folded, copied and deleted with keys alone, and dragged with the mouse. Every step can be undone.
- [x] There are 14 arrangements for a map and for single branches: both sides, one side, braces, organization, tree, roadmap, causes, table and grid. Topics never overlap.
- [x] A map has a theme, a kind of line, a font, optional numbers and a compact form. A topic has its own shape, fill, branch color and letters.
- [x] A topic holds symbols, tags, a note, a web address, a remark, an icon, a picture, progress, days and an assignee. The progress of a topic sums up what is below it.
- [x] Topics can stand alone, be joined by labeled connections, be enclosed by a group and be summed up.
- [x] A topic can be connected with a ticket or feature or create a ticket. It then shows a symbol and has the same title as the ticket.
- [x] The panel shows the topics as an outline with search, which works with keys and screen readers.
- [x] One branch can be shown alone, and a map can be presented step by step. The movement stops for people who prefer less motion.
- [x] .xmind files, also of old versions, OPML, FreeMind, Markdown and text can be opened. XMind, OPML, Markdown and text can be saved.
- [x] A file that is broken or hostile adds nothing, and the page says so.
- [x] Maps with thousands of topics stay fluent.

## Decisions and open questions

- Names, themes, symbols, drawings and code are our own. XMind is only named where its file type is meant. The parser is our own as well.
- A map is one object of the board. It stores what topics are and how they belong together. Places are computed, so agents and other programs can read it without geometry.
- A map holds up to 5000 topics on up to 100 levels.
- Tab adds a topic while one is chosen. Escape leaves the topic, so nobody is trapped, and Insert does the same as Tab.
- Files that do not know sums, groups or connections keep the topics of sums and leave the rest out.
- Not included: formulas, sound notes, a Gantt view, files with a password and working on one map together at the same time.

## Verification

`npm run check`, `tests/mind.test.mjs` (all arrangements with random maps), `tests/mind-files.test.mjs` and the Chrome smoke test (`checkMindMaps`). In Chrome a map with 4041 topics was added in 0.12 s. The median time for a picture was 17 ms while writing, moving the view and zooming.
