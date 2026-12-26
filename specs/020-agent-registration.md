# 020 Agent self-registration

Status — Proposed, waiting for approval of the acceptance criteria

## Request

Let agents register themselves through MCP. An administrator sets the default permissions for self-registration. Registration tokens can grant different permissions. Every agent must be remembered between sessions, in all harnesses.

## Who and why

Agents such as Claude Code, Codex, Gemini CLI and Cursor should start working without someone creating a service account and copying a token for each one. The owner still decides what they may do and sees who did what.

## Findings

- MCP gives servers no memory on the client. The 2026-07-28 revision removes protocol sessions and makes every request independent. Most harnesses still use older revisions and send their name only when connecting.
- A model cannot be trusted to remember a credential. A token returned by a tool also ends up in transcripts.
- Harnesses do remember two things: OAuth logins, which they store and refresh, and the address and headers in their own configuration. A published compatibility table lists OAuth for Claude Code, Codex, Gemini CLI, Cursor, VS Code and Zed. The Claude Agent SDK has only headers.
- Dynamic client registration is deprecated in the newest revision, but Gemini CLI has no support for its replacement, client metadata documents.

## Acceptance criteria

Settings

- [ ] Agent self-registration is a tab on the Settings page, next to Service accounts. Nothing about agents appears in the user's own section.
- [ ] The administrator turns self-registration on with approval. It is off by default.
- [ ] The tab sets the default permissions, project access and lifetime for approved agents, with the same choices as service accounts.

Sign-in, for harnesses with OAuth

- [ ] Given only the MCP address, when a harness connects, the browser opens Literalo and shows the agent's name, the requested access and the defaults. The signed-in person approves, reduces or refuses it.
- [ ] After approval the harness reconnects in later sessions without asking, until the agent expires or is revoked.
- [ ] When self-registration is off, no new agent can register and existing agents keep working.

Registration tokens, for unattended agents

- [ ] A person can create several tokens, each with its own permissions, projects, expiry and maximum number of agents.
- [ ] Literalo shows a ready configuration for common harnesses. It contains the token and an agent name in the address, so the same agent is recognized without any memory.
- [ ] The first call registers the agent. Later calls with the same token and name use the same account.
- [ ] An expired or full token registers no new agent. Revoking a token stops all its agents.

Accounts

- [ ] The list shows each agent's name, how it registered, its permissions and when it was last seen. Each agent can be revoked.
- [ ] Records and comments show which agent wrote them.
- [ ] An agent never gets more access than the person who approved it or created its token, and it cannot approve others.
- [ ] Rate limits apply per agent. Failed registrations are limited, and tokens are stored only as digests.
- [ ] With account sync, agents registered by token are recognized on every installation.

## Out of scope

- Hosted clients such as ChatGPT and claude.ai connectors. They cannot reach an address on this computer.
- Registration without approval or token.
- Agent access to administration.

## Decisions and open questions

- Agents extend the existing service accounts, so permissions, expiry, revocation and sync stay in one place.
- The agent name is declared by the agent. It tells agents apart but does not protect them from each other when they share a token. Separate tokens do.
- OAuth sign-ins stay on their installation, because the login belongs to one local address.
- Open: should Settings also get a Users tab, where the administrator lists, blocks and removes people?
- Open: do agents work in the workspace of the person who approved them, or in their own?
- Open: may members approve agents and create tokens for their own workspace, or only the administrator?

## Planned verification

An MCP client goes through registration, approval, reconnection and revocation against an isolated server. The browser smoke test covers settings and approval, with screenshots. At least Claude Code is checked by hand against a temporary workspace.

## Sources

- [MCP 2026-07-28 changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [MCP client registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration)
- [Client compatibility table](https://zuplo.com/learn/mcp/compatibility)
- [Better Auth MCP plugin](https://better-auth.com/docs/plugins/mcp)
