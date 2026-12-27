# From files to records

Fill a field only when the files say something about it. Leave out the others. The descriptions of the save tools list all fields and allowed values.

## Project

One for the product, not one for each repository or package. Look for an existing one by name before you create it.

- Title: the name of the product.
- `Description`: what it is, for whom, and its principles if they are short.
- `Category`, `Type`, `License`, `Tags`: only if they are written somewhere. A license is never guessed.

## Feature

- Title: what the product can do, in the words of the spec, without number or status.
- `Description`: goal, users, scope and what is out of scope. Short enough to be read.
- `Mentioned in`: the path of the main file. This is how it is found again.
- `Development status`: the status as the spec has it.
- `Category`: the group in which the spec stands, if there is one.
- `Since`, `Release planned`, `Version`: only if they are written.
- `Last change`: the commit that built it, if the spec or the git log names it. Not the commit that only wrote the spec.

## Ticket

Make a ticket for work that somebody can take and finish.

- A list of tasks: one ticket for each task of the first level. Tasks below it go into `Plan` as a list. Small steps that only make sense together become one ticket.
- A spec with criteria but no tasks: one ticket for the whole spec, if it is not finished.
- Known gaps of a finished spec: one ticket each, if they are work and not just remarks.
- Finished specs and tasks: no ticket. The feature tells that it exists. Create them only if the user wants the history.

Fields:

- `Feature`: the ID of the feature. Always, when there is one.
- `Acceptance criteria`: the list from the file, word for word, with its boxes.
- `Plan`: steps and files from the plan. `Tradeoffs`: rejected ways and reasons.
- `Comprehensive description`: what a person needs to begin, and as the last line `Source: <path>#<heading>`.
- `Assignee`, `Owner`, `From`, `To`: only if they are written.
- `Tags`: labels from the files, such as the number of a user story.

Status:

| In the files                              | Status       |
| ----------------------------------------- | ------------ |
| idea, proposed, draft, backlog, no status | "Draft"      |
| being researched, needs clarification     | "In Study"   |
| approved, accepted, ready, planned        | "Prepared"   |
| in progress, some tasks are done          | "Developing" |
| all tasks are done, not checked           | "Developed"  |
| being tested                              | "Testing"    |
| in review                                 | "Review"     |
| done, implemented, on the main branch     | "Merged"     |
| shipped, with a version or a date         | "Released"   |
| rejected, cancelled, won't do             | "Canceled"   |
| given up after work began                 | "Abandoned"  |
| superseded, kept for reference            | "Archived"   |

## Discussion

One for each open question, proposal or decision record. Do not put several questions into one, and do not make one for remarks without a question.

- Title: the question, or the title of the decision.
- `Description`: context, options, and the decision if there is one. The last line is `Source: <path>#<heading>`.
- `Thread type`:

| In the files                                | Thread type               |
| ------------------------------------------- | ------------------------- |
| a proposal that is not accepted             | "Feature proposal"        |
| a bug or an incident                        | "Issue"                   |
| moving to another system, version or format | "Migration consideration" |
| competitors, users, prices                  | "Market analysis"         |
| choice of technology, research, ADR         | "Technology research"     |
| everything else                             | "General"                 |

If a question already has work, create the ticket with `create_ticket` and pass `discussionId`, so both are linked.

## Asset

Only if the user wants the files too. Up to 2 MiB each.

- Diagrams as SVG or PNG, and sources such as Mermaid or PlantUML as `text/plain`, with the `Diagram type` that the tool lists.
- Decision records as documents: the Markdown file as `text/plain` with its name, or the PDF, with the `Diagram type` "Decision record".
- `Description`: what it shows, and the line `Source: <path>`.
- `License`, `Author`: only if they are known.
