# 059 Present boards

Status — Implemented

## Request

"Also add possible for board editor to make presentation also frame scoped or for all elements not only mind maps"

## Who and why

People who show a board to others. So far only a mind map could be shown step by step.

Out of scope: notes for the speaker, other people who follow live, export as slides.

## Acceptance criteria

- [x] Given a board with frames, "Present" shows one frame after another on the full screen. Only what is in the frame is seen.
- [x] The order of the frames can be changed, and frames can be left out. Both are saved with the board.
- [x] What is in a frame can appear one by one.
- [x] Given any board, all objects or only the selected ones are shown one after another. The view moves to each, and the others fade. Groups are one step, and mind maps go on with their topics.
- [x] Given a selected frame, the presentation starts there, or goes through its objects only.
- [x] The arrow keys, a click, buttons and a list of all steps lead through it. Escape ends it and brings the view back.
- [x] A saved illustration is presented from its page, without opening the editor first.
- [x] People who asked for less motion get no moving view.

## Decisions and open questions

- Frames are in reading order until somebody changes it.
- Objects are in reading order: rows from top to bottom, each from left to right.
- Connectors are not a step of their own. They appear with the second object they connect.
- Locked objects belong to a presentation like all others.
- A frame shows everything that lies on it, cut at its edge. For the steps, an object belongs to the smallest frame around its middle, as agents read it.
- A frame that is left out is shown anyway when somebody presents it from its own toolbar.
- Without a choice, a saved board shows its frames, a single mind map its topics, and any other board its objects.
- Assumption: slides change without a moving view, because that is what people know. Between objects the view moves.

## Verification

- `bun test ./tests/steps.test.mjs`: the order, frames that are left out, one by one, groups, connectors, locked objects, maps, a selection and one frame.
- `node tests/present.mjs`: all ways in Chrome on the full screen, by keys, clicks and the list, the pixels of slides and of what fades, the view afterwards, the saved order, presenting from the asset, and less motion.
- `node smoke.mjs`: mind maps are presented as before.

Gaps: links on the board cannot be opened while it is presented. A document is one step, its pages follow only when they were extracted.

## Learned

- A click that starts something also reaches the listeners around it, which already see the new state.
