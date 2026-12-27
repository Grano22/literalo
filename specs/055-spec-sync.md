# 055 Spec sync

Status — Implemented

## Request

"time to implement spec driven mutator from the literalo, sync them to the file if the project dir is specified", with a proposal of an agent that is to be implemented: change specs piece by piece, never write them anew, keep a small sync file, show the difference first, and never commit.

## Who and why

A person plans in Literalo and works with agents on specification files in a repository. [052](052-agent-skills.md) brings files into Literalo. This is the way back, so that both say the same.

Out of scope: committing, live updates, new specs and tasks from files (the import skill does that), and writing descriptions of features back, because they are summaries.

## Acceptance criteria

- [x] Given a project, the administrator connects a folder with a Git repository to it. Nobody else can, and no field of a record does.
- [x] Given a connected folder, the page of the project shows each change with its difference. Nothing is written before somebody chose it, and nothing is committed.
- [x] A new feature becomes a spec with the next number, from the template of the repository if it has one, and a row in the index.
- [x] A new ticket becomes an open task in the list of its spec.
- [x] A finished ticket ticks its task only with evidence, which is a comment or a line in its description that begins with "Evidence:". The evidence is written below the task. The status of a spec is never changed.
- [x] A changed acceptance criterion changes the same criterion in the spec and keeps its number and form.
- [x] An open question whose discussion has "Answer:" or "Decision:" becomes a draft of a decision record if the repository has them. Otherwise it moves from the open questions to the decisions.
- [x] When only the file changed, Literalo is offered the change. When both changed, both versions are shown and a person decides.
- [x] A file with uncommitted changes is not written, unless they are the ones Literalo made.
- [x] Paths and texts in records cannot reach files outside of the specs and decision records, also not through links.
- [x] Agents with the permission `Files:write` can preview and apply through MCP. A skill tells them to show the differences and ask first.

## Decisions and open questions

- It is a bundled plugin and on by default. Without a folder it does nothing.
- The folder is a setting of this computer. `Locations` only suggests it, since agents may write that field and other computers have other paths.
- `.literalo.json` next to the specs keeps, for each record, the text of both sides when they last agreed. Both are needed, because tickets seldom repeat a task word for word. It replaces the revision and the hash of the proposal, which could only tell that something changed.
- A ticket that came from a file and has no equal task is matched by its words. The page says so, and the line can be read before it is ticked.
- A repository is required, because it is what makes a change visible and reversible.
- Assumption: "finished" means Merged or Released. A task that is ticked in the file sets the ticket to Developed.

## Verification

- `bun test ./tests/spec-sync.test.mjs`: every kind of change in both directions, templates and numbering of two layouts, evidence, conflicts, uncommitted files, paths and links that lead elsewhere, line ends.
- `node tests/specs.mjs`, also with the executable: who may connect and write, MCP permissions, changes that are no longer true, several at once, restart, a repository that tries to run a program through Git.
- `node tests/specs-page.mjs`: the panel, a conflict, a narrow screen, and turning the plugin off.
- By hand on a copy of a repository with 96 specs: 307 criteria and 55 tasks were matched without a false difference. Changing all of them touched only their own words and took under 100 ms.

Gaps: no agent has used the skill from beginning to end yet. Ticks of single criteria are not carried over. A feature that shall never have a spec is offered each time.

## Learned

- Specs of people taught more than the sample: criteria are wrapped, bold or numbered in several ways, and tickets say the same as a task in other words.
- Rewriting a line must keep the links and code in the words that did not change.
