<div align="center">

# ◩ Literalo

**From an idea to a shipped feature, for people and their AI agents.**

Projects, features, tickets, discussions and an endless board.<br>
One file to run. Your data stays on your computer.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-0b7a55?style=flat-square)](LICENSE)
[![Release](../../actions/workflows/release.yml/badge.svg?branch=main)](../../releases/latest)
[![MCP ready](https://img.shields.io/badge/MCP-ready-7a4fd1?style=flat-square)](docs/ai-agents.md)
[![Bun](https://img.shields.io/badge/Bun-1.5-14151a?style=flat-square&logo=bun&logoColor=white)](https://bun.com)
[![Angular](https://img.shields.io/badge/Angular-22-c3002f?style=flat-square&logo=angular&logoColor=white)](https://angular.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Commits: gitmoji](https://img.shields.io/badge/commits-gitmoji-ffdd67?style=flat-square)](https://gitmoji.dev)

[Get started](#get-started) · [Features](#features) · [Connect an agent](#connect-an-agent) · [Documentation](#documentation) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

<img src="docs/images/literalo.gif" width="960" alt="A ticket is dragged to the next stage. On a board, a rough circle becomes a clean one, and the frames are presented as slides.">

</div>

## Why Literalo

Agents write code quickly. What gets lost is **why** it was written, **what was agreed**, and **whether it is really done**. Literalo keeps that in one place that you and your agents share:

| Stage | What Literalo keeps |
| --- | --- |
| 💡 **Idea** | Discussions with a type: proposals, issues, research, migrations |
| 📐 **Spec** | Features with their acceptance criteria and a history of every change |
| 🎫 **Tickets** | A board with nine stages, from Draft to Released, also on your phone |
| 🔎 **Review** | Evidence in the comments, by people and by agents |
| 🚀 **Shipped** | The portfolio of the product: releases, architecture, decisions and assets |

## Get started

### Download

Take the file for your computer from the [latest release](../../releases/latest), unpack it and start it:

```sh
tar -xzf literalo-*.tar.gz
./literalo
```

On Windows, unpack the ZIP file and run `.\literalo.exe` in a terminal in that folder.

Open the private setup link that it prints, and choose a password. That is all: no database, no container, no account elsewhere.

| System | File |
| --- | --- |
| macOS with Apple silicon | `literalo-<version>-macos-arm64.tar.gz` |
| Linux on x64 | `literalo-<version>-linux-x64.tar.gz` |
| Linux on ARM | `literalo-<version>-linux-arm64.tar.gz` |
| Windows on x64 | `literalo-<version>-windows-x64.zip` |
| Windows on ARM | `literalo-<version>-windows-arm64.zip` |

> [!TIP]
> Every file is signed from version 0.2.0 on. Download its `.asc` file too, and check both:
>
> ```sh
> curl -fsSL https://raw.githubusercontent.com/Grano22/literalo/main/.github/signing-key.asc | gpg --import
> gpg --verify literalo-*.tar.gz.asc
> ```
>
> Without GPG, compare the file with `SHA256SUMS` of the release: `shasum -a 256 literalo-*.tar.gz`

> [!NOTE]
> Apple and Microsoft do not know the programs yet. If macOS refuses a file that you downloaded with a browser, run `xattr -d com.apple.quarantine literalo` once. If Windows shows a blue warning, choose **More info → Run anyway**.

### Build it yourself

You need [Node 26](https://nodejs.org).

```sh
npm ci
npm start
```

Then open <http://localhost:4310>. [Development](docs/development.md) has everything else, such as local email and tests.

## Features

### Plan and follow the work

<table>
  <tr>
    <td width="50%"><img src="docs/images/tickets.png" alt="The ticket board with cards in the columns Draft, In Study, Prepared and Developing"></td>
    <td width="50%"><img src="docs/images/ticket.png" alt="The page of a ticket with its nine stages, brief and details"></td>
  </tr>
  <tr>
    <td><b>Ticket board.</b> Drag cards between nine stages, search with up to five colors at once, and copy any field with a click.</td>
    <td><b>Tickets.</b> The brief, the plan and the acceptance criteria are edited in place. Every ticket can belong to a feature.</td>
  </tr>
  <tr>
    <td><img src="docs/images/features.png" alt="Feature cards with version, state, tags and progress"></td>
    <td><img src="docs/images/discussions.png" alt="Discussions with colored types and a table in Markdown"></td>
  </tr>
  <tr>
    <td><b>Features.</b> Version, state and progress, with a timeline of what changed, when and in which commit.</td>
    <td><b>Discussions.</b> Typed threads in Markdown, which become a ticket with one click.</td>
  </tr>
</table>

### Think on an endless board

<img src="docs/images/board.png" alt="A board with four frames: sticky notes, an architecture diagram, a mind map, and cards with a table">

- **Everything on one board:** sticky notes, shapes, tables, mind maps, frames, cards of real tickets, and thousands of icons, also for cloud architecture.
- **Draw roughly, get it clean:** your strokes become figures, letters and arrows, and you can change every correction later.
- **Documents:** put a PDF on the board, turn its pages or lay them all out.
- **Present it:** show frames like slides, or one object after another.
- **Fast:** large boards stay fluent, and tests make sure that it stays this way.

### Know your product

<img src="docs/images/portfolio.png" alt="The portfolio of a project with logo, tags, releases and details">

- **Portfolio:** releases, brand, architecture diagrams and decision records on one page.
- **Assets with their license:** pictures, icons, fonts, documents and 3D models. Literalo tells you where a license is missing.
- **Viewers:** PDF with search and slides, photos with their metadata, and 3D models with wireframe, UV and exploded views.

### And below it

- 🔌 **Plugins** add tools and pages. [Write your own](docs/specs-and-plugins.md) in a few lines.
- 🔁 **Spec sync** writes changes back into the specifications of your repository, piece by piece.
- ☁️ **Sync** with your own PostgreSQL and S3 storage, and work on without a connection.
- 🛟 **Recovery** after a crash, even when the process was killed.
- 🔐 **Sign-in** with passkeys, passwords, Google or OpenID Connect.

## Connect an agent

Literalo speaks [MCP](https://modelcontextprotocol.io). Agents find work, read boards, create tickets and record what they changed, each with an account and permissions of its own.

**1.** Turn on **Settings → Self-registration**, or create a service account in **Settings → Accounts**.

**2.** Add the address to your agent. For Claude Code:

```sh
claude mcp add --transport http literalo http://localhost:4310/mcp
claude mcp login literalo
```

**3.** Install the skills, which teach agents how to use it:

```sh
./literalo skills install
```

Now ask your agent, for example:

```text
What should I build next in Literalo?
Import the specs of this repository into Literalo.
Read the board "Nimbus 1.5" and create a ticket for each risk.
```

Claude Code, Codex, OpenCode, Gemini CLI, GitHub Copilot and Cursor are supported. [More about agents](docs/ai-agents.md)

> [!IMPORTANT]
> Give each agent only the projects and permissions that it needs. You can revoke its access at any time, and its records still show who made them.

## Settings

Literalo needs none of these to start.

| Variable | What it does | Default |
| --- | --- | --- |
| `PORT` | The port of the server | `4310` |
| `LITERALO_HOME` | Where your data is | `~/.literalo` |
| `LITERALO_ADMIN_EMAIL` | The address of the first administrator | a local one |
| `LITERALO_SYNC_FILE` | [Sync](docs/sync-and-recovery.md) with PostgreSQL and S3 | off |
| `LITERALO_MEMORY_MB` | The most memory it may use | 80 %, at most 4 GB |

> [!WARNING]
> Literalo is made for your own computer and listens only there. Do not put it on the public internet as it is. Back up the data folder before you update.

## Documentation

| Page | What it covers |
| --- | --- |
| [Setup and accounts](docs/setup.md) | Data, mail, sign-in providers and the settings of the administrator |
| [Agents](docs/ai-agents.md) | MCP, permissions, self-registration and skills |
| [Spec sync and plugins](docs/specs-and-plugins.md) | Keep specifications in line, and extend Literalo |
| [Sync and recovery](docs/sync-and-recovery.md) | Several installations, overload and crashes |
| [Development](docs/development.md) | Run, test and build from source |
| [Design](design.md) and [specifications](specs/README.md) | What Literalo is, and why it is that way |

## Contributing

Ideas, bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) shows how a change goes from a specification to a release.

> [!CAUTION]
> Do not report a security problem in a public issue. [SECURITY.md](SECURITY.md) says how to do it privately.

## License

[Apache License 2.0](LICENSE). The [agent skills](features/skills/templates) have the MIT license, so you can put them into any repository. Fonts, icons and libraries of others keep their own licenses, and each release lists them.
