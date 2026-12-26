# 020 Agent self-registration

Status — Implemented

## Request

Let agents register themselves through MCP. An administrator sets the default permissions for self-registration. Registration tokens can grant different permissions. Every agent must be remembered between sessions, in all harnesses.

Settings must have one account list with service accounts and normal accounts, with a way to impersonate real accounts and to test MCP calls. Self-registration, with its defaults and tokens, is a separate tab.

Forget the session of an agent, not the agent, so it stays visible who made features, tickets and discussions. An agent should get back into its account with something its harness keeps: an agent file, the session, memory or another token.

## Who and why

Agents such as Claude Code, Codex, Gemini CLI and Cursor should start working without someone creating a service account and copying a token for each one. The owner still decides what they may do and sees who did what.

## Findings

- MCP gives servers no memory on the client. The 2026-07-28 revision removes protocol sessions and makes every request independent. Most harnesses still use older revisions and send their name only when connecting.
- A model cannot be trusted to remember a credential. A token returned by a tool also ends up in transcripts.
- Harnesses do remember two things: OAuth logins, which they store and refresh, and the address and headers in their own configuration. A published compatibility table lists OAuth for Claude Code, Codex, Gemini CLI, Cursor, VS Code and Zed. The Claude Agent SDK has only headers.
- Dynamic client registration is deprecated in the newest revision, but Gemini CLI has no support for its replacement, client metadata documents.

## Acceptance criteria

Accounts tab

- [x] Settings has an Accounts tab. One list holds people and service accounts, including agents that registered themselves. The administrator sees all of them, a member sees their own.
- [x] Each entry shows its type, owner, permissions, expiry and when it was last seen. Service accounts can be created, revoked and given a new token here.
- [x] The administrator can act as a verified person. A banner shows this on every page and ends it. It ends by itself after an hour.
- [x] While acting as someone, the administrator cannot change that person's sign-in or create credentials, and saved records name the administrator.
- [x] User accounts are for people, service accounts and agents are for MCP. Each kind has its own icon in the list.
- [x] A test panel lists the MCP tools of a service account or agent and runs them with its permissions, without its token. User accounts have no MCP access and no test. Members can test only their own service accounts.

Self-registration tab

- [x] A separate tab holds the default permissions and the registration tokens. Self-registration is off by default, and only the administrator can turn it on.
- [x] Without a token, a harness gets only the MCP address. The browser opens Literalo and shows who asks, preselecting the defaults. The signed-in person approves, changes or refuses.
- [x] After approval the harness reconnects in later sessions without asking, until the agent expires or is revoked.
- [x] Tokens have their own permissions, projects, expiry and maximum number of agents. Literalo shows a ready configuration for common harnesses, with the token and an agent name in the address.
- [x] The first call with a token registers the agent. Later calls with the same token and name use the same account.
- [x] An expired or full token registers no new agent. A revoked agent cannot register again with the same token and name. Revoking a token stops all its agents.
- [x] When self-registration is off, nothing new registers and existing agents keep working.

Returning to an account

- [x] Every agent learns its account ID from the server instructions and from `who_am_i`. It is asked to note the ID in the conversation, its memory or, if the user agrees, the project's agent file.
- [x] `resume_account` continues the noted account from another session or harness of the same owner. It needs a valid sign-in, never adds permissions, and does not reach revoked accounts.
- [x] A harness can send its session ID as `X-Literalo-Session` or `?session=` together with a registration token. The same session always reaches the same account.
- [x] A harness that lost its sign-in can continue an existing account on the approval page.
- [x] The owner can give an account a new token. The previous sign-in stops working.

Guidance

- [x] Agents need no skill. The server explains the workflow, tools list every field with its allowed values, and refused calls say what to correct.
- [x] Approval and token forms say which choice is missing.

Safety

- [x] Agents work in the workspace of the person who approved them or created their token. They cannot manage accounts.
- [x] Records keep who created them and who changed them last, as ID and name, for people and agents.
- [x] Revoking ends only the sign-in. Accounts are never deleted, also when their registration token is revoked.
- [x] Rate limits apply per agent. Tokens are stored only as digests.
- [x] With account sync, tokens and their agents are recognized on every installation.

## Out of scope

- Hosted clients such as ChatGPT and claude.ai connectors. They cannot reach an address on this computer.
- Registration without approval or token.
- Agent access to administration.

## Decisions and open questions

- Agents extend the existing service accounts, so permissions, expiry, revocation and sync stay in one place.
- The agent name is declared by the agent. It tells agents apart but does not protect them from each other when they share a token. Separate tokens do.
- Account and session IDs are not secrets, so they may appear in committed files and transcripts. Alone they open nothing. Agents of one owner with enough permissions can still pass as each other.
- An OAuth login works only at the address of its installation. The account itself syncs, so another installation knows its author.
- Records from before this change have no known creator.
- Every user may let agents into their own workspace. The defaults only preselect permissions, because each user can already give a service account any access to their own records.
- Acting as a person switches the effective user on the server. The administrator keeps their own session, so signing out or restarting Literalo ends it.
- The maintained Better Auth MCP plugin handles OAuth. Dynamic client registration is enabled because Gemini CLI needs it. Client metadata documents are left out, because they need outgoing requests that Bun cannot protect with the bundled transport.
- Losing an account also ends the OAuth login of its harness, because it would otherwise renew the login instead of asking again.
- Access tokens last 30 days, because some harnesses never ask for renewal. Every call still checks the account, so revoking works at once.

## Verification

Passed `npm run check`, `npm run test:agents` from source and with the executable, and the smoke, account, MCP, sync, account sync, recovery and stress suites. The agent suite uses the official MCP client for registration, approval in Chrome, renewal after signing out of the browser, revocation, tokens, returning to an account, acting as a member and the test panel. It also connects the installed Claude Code with the command Literalo shows. Claude Code also signed in through the browser by hand, in a terminal. Codex read the shown configuration. Data from the previous version opened with its service account working.

Not verified: Gemini CLI, Cursor and other harnesses, and how reliably each model notes its account ID when asked. Blocking and deleting people was not requested and is not included.

## Sources

- [MCP 2026-07-28 changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [MCP client registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration)
- [Client compatibility table](https://zuplo.com/learn/mcp/compatibility)
- [Better Auth MCP plugin](https://better-auth.com/docs/plugins/mcp)
