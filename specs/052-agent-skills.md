# 052 Skills for agents

Status — Implemented

## Request

The executable holds skills as Markdown files and installs them with a subcommand for all popular agents, such as Claude Code, Codex and OpenCode. Every skill has complete metadata, with version 0.1 and the MIT license. One skill creates everything in Literalo from the files of spec-driven development: features, tickets and so on.

## Who and why

People who connect their agents to Literalo and want them to use it well without explaining it each time, and teams whose plans are in specification files. A marketplace, skills written by users and updates over the network are out of scope.

## Acceptance criteria

- [x] `literalo skills install` writes all skills for all supported agents into the home folder. Names of agents after it narrow this down, and `--project` writes into the current folder instead.
- [x] Claude Code, Codex, OpenCode, Gemini CLI, GitHub Copilot and Cursor are supported. Agents that read the same folder share one copy.
- [x] The skills come from the executable. Nothing is downloaded, and no server or workspace is started or touched.
- [x] `literalo skills list` shows where each skill is installed and whether it is current. `literalo skills remove` takes them away.
- [x] Installing again updates the skills. Files that someone changed, and skills with the same name from elsewhere, stay as they are unless `--force` is given.
- [x] Every skill fills all fields of the Agent Skills specification: name, description, license, compatibility, metadata with version, and allowed tools. The license text and the settings of Codex, with the address of this Literalo, are included.
- [x] The skill `literalo` teaches how to find, read and record work.
- [x] The skill `literalo-import-specs` finds specification files of common tools, shows a plan, and after approval creates the project, features, tickets and discussions. Running it again updates them and creates no copies.
- [x] Without a subcommand Literalo starts as before. Unknown ones are refused with help.

## Decisions and open questions

- `.agents/skills` is read by all of these agents but Claude Code, which reads `.claude/skills`. So two folders are enough. Cursor, OpenCode and Copilot also read the folder of Claude Code and find the same skill twice, with the same content.
- The version is the text "0.1", because the specification allows only text in metadata.
- Only tools that read are allowed in advance. Agents still ask before they write.
- A small file `.literalo.json` in each skill holds checksums of what was installed. It tells updates from changes by people.
- The address of Literalo is written into the skills. An address with a token is refused, because skills are often committed.
- The skill finds earlier records by the path of their file, which it stores with each record, and needs no program of its own.

## Verification

- `bun test ./tests/skills.test.mjs`, also with `LITERALO_BINARY` for the executable: installing, choosing agents and folders, updating, removing, changes of people, links that lead elsewhere, wrong input. It checks the metadata against the limits of the specification, and that every tool, field, status and thread type in the skills exists in Literalo.
- `node tests/skill-import.mjs`, also with the executable: makes the calls that the import skill asks for, with all values of its tables, finds the records again by their file, and updates them.
- By hand in an empty home folder: Codex 0.179, OpenCode 2.2.5 and Claude Code 2.1.358 list both skills after `literalo skills install`.

Gaps: no model has followed the import skill from beginning to end yet. Gemini CLI, GitHub Copilot and Cursor were not started here, and their folders are taken from their documentation.

## Learned

- OpenCode answers the first request for its skills before it has read them.

## Sources

- [Agent Skills specification](https://agentskills.io/specification)
- [Claude Code](https://code.claude.com/docs/en/skills), [Codex](https://learn.chatgpt.com/docs/build-skills), [OpenCode](https://opencode.ai/docs/skills/), [Gemini CLI](https://geminicli.com/docs/cli/skills/), [GitHub Copilot](https://docs.github.com/en/copilot/concepts/agents/about-agent-skills), [Cursor](https://cursor.com/docs/skills)
- [OpenSpec](https://github.com/Fission-AI/OpenSpec), [Spec Kit](https://github.com/github/spec-kit), [Kiro](https://kiro.dev/docs/specs/)
