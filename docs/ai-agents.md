# Agents

How AI agents work with Literalo, through MCP and skills.

## MCP and service accounts

Open **Settings → Accounts → New service account**, name the credential, pick the projects and check each read or write permission it needs. Deleting projects is a separate permission. Copy the token when it appears. Tokens expire after 30 days by default and can be revoked from the same screen. Choosing all projects includes future projects and permits project creation when Project write is enabled.

The server prints its MCP address at startup. Connect your MCP client using Streamable HTTP at `http://localhost:4310/mcp` and set the `Authorization` header to `Bearer <token>`. Use your running port, such as 4312 for `task dev`. Keep the token in the client's secret store or environment.

Use `tools/list` and its cursor to discover allowed tools. `find_tool` supports exact and partial names. `create_ticket` defaults to Draft. Use `list_tickets` with `projectId`, `status`, `query`, `filters`, `sort`, `limit` and the returned cursor. The other kinds have equivalent list and get tools, plus save tools for creation and updates. Preserve the same record ID and request key across write retries. An update requires the current revision. Get tools include file bytes only when requested.

Agents with Asset read permission can read boards, tables, documents and mind maps with `get_board_objects`. It returns short text or JSON, page by page, and can be narrowed down to a frame, a type, a search or a branch of a mind map. With Asset write permission they can also react to objects with an emoji through `react_to_board_objects`.

Run `npm run test:mcp` against an isolated workspace on port 4396.

### Accounts and self-registration

**Settings → Accounts** lists people, service accounts and agents. The administrator can act as a member for up to an hour and test MCP calls as any service account or agent. People have their own icon and no MCP access. Test calls are real and may change records.

**Settings → Self-registration** lets agents register themselves. It is off until the administrator turns it on.

- Without a token: add only the MCP address to the harness. The browser opens once and asks you to approve. Claude Code opens it with `claude mcp login literalo` or from `/mcp`, in your own terminal. An agent cannot sign in by itself.
- With a registration token: copy the configuration Literalo shows. Each agent name gets its own account, without asking.

Every agent learns its account ID and is asked to note it in its memory or agent file. You can also add it yourself, for example to `AGENTS.md`:

```md
Your Literalo account ID is <account ID>. If who_am_i returns another ID, call resume_account with it.
```

The ID is not a secret and opens nothing without a valid sign-in. Harnesses that can send their session ID may add it as `X-Literalo-Session` next to a registration token. If a harness lost its sign-in, continue its account on the approval page or choose **New token** in the account list. Revoking an agent keeps its account, so records still show who made them.

Run `npm run test:agents` to verify this on port 4379.

### Skills for agents

The executable holds skills that teach agents to work with Literalo. Install them once, and again after an update:

```sh
literalo skills install                 # all agents, in your home folder
literalo skills install claude codex    # only these
literalo skills install --project       # in the current folder, to share them with a repository
literalo skills list
literalo skills remove
```

Claude Code, Codex, OpenCode, Gemini CLI, GitHub Copilot and Cursor are supported. Pass `--url` when your Literalo does not run on port 4310. `task skills` installs them for the Literalo in `../literalo-shared`.

- `literalo` finds, reads and records work.
- `literalo-sync-specs` compares both sides later and writes the changes that you choose.
- `literalo-import-specs` creates the project, features, tickets and discussions from specification files, such as those of Spec Kit, OpenSpec, Kiro or a folder with numbered specs. Ask your agent: "Import the specs of this repository into Literalo."

Skills are in [features/skills/templates](../features/skills/templates) and have the MIT license. Files that you changed are kept unless you pass `--force`. Raise `version` in the metadata when you change a skill.
