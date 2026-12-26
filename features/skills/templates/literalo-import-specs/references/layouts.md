# Layouts of specification files

Several of them can be in one repository. If two describe the same feature, take the one that is maintained and ask when that is unclear.

## Numbered specs

`specs/001-name.md`, often with `specs/README.md` as an index and `specs/template.md`.

- One file is one feature. The number is not part of the title.
- The index or a line such as `Status — Implemented` tells the status. If they differ, trust the file and tell the user.
- Boxes `- [ ]` and `- [x]` are acceptance criteria, not separate tasks.
- `design.md`, `README.md` or `AGENTS.md` in the root describe the product.

## Spec Kit

`specs/001-name/` with `spec.md`, `plan.md`, `tasks.md`, and sometimes `research.md`, `data-model.md`, `quickstart.md`, `contracts/`. Principles are in `.specify/memory/constitution.md`.

- One folder is one feature. `spec.md` has user stories, requirements and criteria. `plan.md` is how it is built.
- `tasks.md` has lines such as `- [ ] T012 [P] [US1] Create the model in src/…`. `[P]` means that it can be done in parallel, `[US1]` names the user story.
- `[NEEDS CLARIFICATION: …]` marks an open question.
- `research.md` holds decisions with their reasons.

## OpenSpec

`openspec/specs/<capability>/spec.md` is what the product does now. `openspec/changes/<name>/` holds planned changes with `proposal.md`, `tasks.md`, sometimes `design.md`, and changed requirements in `specs/`. `openspec/changes/archive/` holds finished ones.

- One capability is one feature. `### Requirement:` with its `#### Scenario:` are acceptance criteria.
- One change is work on a feature: its tasks become tickets of the capability that it changes. A change with a new capability also needs a feature.
- The archive is history. Leave it out unless the user wants it.

## Kiro

`.kiro/specs/<name>/` with `requirements.md` or `bugfix.md`, `design.md` and `tasks.md`. `.kiro/steering/` describes the product and its technology.

- One folder is one feature. Requirements have the form "WHEN … THE SYSTEM SHALL …" and are acceptance criteria.
- A folder with `bugfix.md` is one ticket of the feature that has the bug, not a new feature.
- `tasks.md` is a numbered list with boxes and tasks below tasks.

## Decision records

`docs/adr/`, `docs/decisions/`, `doc/adr/` or `adr/`, with files such as `0007-use-sqlite.md`. Each one is a discussion. The usual parts are status, context, decision and consequences.

## Everything else

`PRD.md`, `docs/prd/`, `requirements.md`, `ROADMAP.md`, `BACKLOG.md`, `TODO.md`, `docs/epics/`, `docs/stories/`, and Gherkin files `*.feature`.

- An epic or a chapter of a PRD about one ability of the product is one feature. A story is a ticket.
- An item of a roadmap is a feature that is not built yet. An item of a backlog or TODO list is a ticket.
- A Gherkin file belongs to a feature as acceptance criteria.

If nothing fits, show the user three files with your reading of them, and ask.
