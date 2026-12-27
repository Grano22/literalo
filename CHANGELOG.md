# Changelog

Each version has its own section, and its release shows the same text. The versions follow [Semantic Versioning](https://semver.org). The numbers in brackets are the [specifications](specs/README.md).

## [0.2.0] - 2026-12-27

Update all installations that sync with each other. Version 0.1.0 does not know the new ticket statuses.

### Added

- Literalo for Windows, on x64 and ARM (063)
- Tickets can be abandoned or canceled. They leave the board, stay in the list, and do not count in the progress of a feature (065)
- Every file of a release is signed with GPG. The README says how to check it (067)

### Changed

- Every page fits phones and tablets, also on their side. The header takes one line instead of three, and the board has more room and reachable tools (066)
- The skills for agents know the new statuses. Run `literalo skills install` again

## [0.1.0] - 2026-12-27

The first release.

### Added

**Plan and follow the work**

- Projects with a portfolio of releases, brand, architecture and assets
- Features with versions, states and a timeline of their changes, also by Git commit
- A ticket board with nine stages, and a page for each ticket
- Discussions with types, in Markdown with tables, code and alerts
- Searches with up to five colors at once

**The board**

- An endless board with notes, shapes, tables, mind maps, frames, cards, connectors and thousands of icons
- Rough drawings become figures, and every correction can be changed later
- PDF documents on the board, also with a password (058, 060)
- Presentations of frames, of all objects or of a selection (059)
- Import of mind maps from XMind

**Files**

- Assets with their license, from files, addresses and ZIP archives
- Viewers for PDF (057), photos (051) and 3D models (050)
- Decision records next to the architecture diagrams (056)

**Agents**

- An MCP server with permissions for each agent, and self-registration
- Skills for Claude Code, Codex, OpenCode, Gemini CLI, GitHub Copilot and Cursor (052)
- Sync with the specifications of a repository (055)

**Running it**

- One file to run, for macOS and Linux
- Sign-in with passkeys, passwords, Google and OpenID Connect
- Plugins (054)
- Sync through your own PostgreSQL and S3 storage
- Limits against floods, and recovery after crashes (019)
- The Apache License 2.0 (061)
