# Literalo

## Development with email

Run `npm ci` with Node 26 and npm 12, then `task dev` with Docker Compose and Go Task v3. This starts Literalo at [localhost:4312](http://localhost:4312) with a separate `.dev-workspace` directory and [Mailpit](http://127.0.0.1:8125). The development administrator is `admin@literalo.test`. Use the one-time setup link printed in the terminal to set its password. Keep this link private. Restarting before setup generates a fresh link.

Use **Create account** and check Mailpit for the verification link. Click your name in the header to enroll or remove passkeys, update a password and sign out. **Forgot password?** sends a single-use link valid for 30 minutes. Use the same computer and port to open links. The inbox accepts SMTP on 127.0.0.1 port 1125. Anyone with local access to Mailpit can read its messages and use its reset links. Use test identities only. Stop Mailpit with `docker compose stop mailpit`.

## Local workspace

Run `npm start` or the standalone executable. The default origin is [localhost:4310](http://localhost:4310) on IPv4 loopback. Keep the hostname for passkeys. Override the port and data directory with `PORT` and `LITERALO_HOME`. On first startup, choose a password through the private administrator link. No shared password is issued. Set `LITERALO_ADMIN_EMAIL` before first startup to use a real mailbox. The offline fallback `admin@literalo.invalid` cannot receive email or reset links. Keep its credentials safe and register a backup passkey.

Before upgrading, stop older processes and back up the data directory (default `~/.literalo`). On first use, existing records in `workspace.sqlite` are copied once to the administrator's workspace. The original database remains unchanged. Later edits in the old application will not sync. Keep `accounts.sqlite` and `workspaces.sqlite` together in backups, including SQLite WAL files if present. Protect access to these files and the terminal. The local service assumes a trusted computer.

### Mail and identity providers

Set server environment variables as shown in [.env.example](.env.example). Registration by email and password reset require configured SMTP or development Mailpit. For real delivery set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM`. SMTP requires TLS, with implicit TLS on port 465 and STARTTLS otherwise. Do not mix test and real credentials or data directories.

- Google requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Register `http://localhost:4310/api/auth/callback/google` with the provider.
- OpenID Connect SSO requires `OIDC_DISCOVERY_URL` (HTTPS), `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`. Register `http://localhost:4310/api/auth/callback/sso`. Use a trusted provider with discovery, signed ID tokens, PKCE and a verified email claim.
- Match the callback port to the running server. Automatic account linking is disabled. Credentials stay on the server. This build is intended for loopback use.

### Email delivery

[Mustache templates](features/accounts/server/templates.ts) render HTML and plain text. SQLite triggers write creation and password notifications in the same transaction as the account change. Verification and reset callbacks also enqueue messages. The embedded worker leases up to three pending messages at a time and retries with backoff and jitter. An expired lease is eligible for recovery after restart. The worker deletes a message only after SMTP accepts it. This provides at-least-once handoff while the service runs and SMTP eventually succeeds. A crash after acceptance can produce a duplicate with the same Message-ID. Recipient inbox delivery depends on the mail provider.

Run `task test:accounts` with Chrome, Docker and free port 4398 for the isolated authentication, email, migration, access-control and retry tests. It uses synthetic addresses and leaves test messages in the development inbox.

## Project selection

Create a project to unlock its dashboards. Enter absolute project paths one per line in Locations. To start from a project directory after building, run the installed node_modules/.bin/bun with the absolute path to server.ts from that directory.

Run `npm run check` for TypeScript and `npm test` for the Angular build and Chrome smoke test. The test needs Google Chrome and port 4397. It creates a temporary workspace and removes it on exit.

See [design](design.md) and [open decisions](to_decide.md).

## Standalone executable

With Go Task v3 installed, run the following from the repository after `npm ci`.

```sh
task create:binary
./bin/literalo
```

Copy the executable alone to another directory on a compatible machine. Run it from a registered project directory to open its portfolio. Otherwise the app starts on Projects. The executable includes Bun and the built frontend. Your workspace stays in the user data directory. Set PORT or LITERALO_HOME in the shell when needed.

Run `task test:binary` to rebuild and test a standalone copy in Chrome.

## Feature development

Start with the [specification index](specs/README.md). Record each request and acceptance criteria before implementation. Update the spec with test results and outstanding decisions when the work is complete.

## Localization

Mark template text with `i18n` and strings in code with `$localize`. `npm run check` reports text that is not marked, and `node tests/i18n.mjs --fix` marks the simple cases. Run `npm run i18n:extract` after changing text to update `locales/messages.xlf`.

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

Skills are in [features/skills/templates](features/skills/templates) and have the MIT license. Files that you changed are kept unless you pass `--force`. Raise `version` in the metadata when you change a skill.

## Spec sync

Changes in Literalo go back into the specs of a repository, piece by piece. On the page of a project, below **Specification files**, the administrator connects the folder of a Git repository. Literalo then lists each change with its difference, and writes only those that you select. It never commits.

| In Literalo | In the repository |
| --- | --- |
| A new feature | A new numbered spec from your `_template`, and a row in the index |
| A new ticket | An open task in the list of its spec |
| A ticket is Merged or Released | Its task is ticked, if a comment begins with `Evidence:` |
| A changed acceptance criterion | The same criterion in the spec, with its number |
| A discussion with `Answer:` or `Decision:` | A draft in `docs/adr` if you keep decision records. Otherwise the question moves to the decisions |

If only the file changed, the change is offered to Literalo. If both changed, you choose. Files with uncommitted changes are left alone, except those that Literalo made. `specs/.literalo.json` holds what both sides said when they last agreed, so commit it with the specs.

Agents can do the same with `preview_spec_changes` and `apply_spec_changes`. Their account needs the permission to read and write files in connected project folders.

This is a bundled plugin. Turn it off in **Settings › Plugins**.

## Plugins

The administrator turns plugins on and off in **Settings › Plugins**, without a restart. Bundled plugins come with Literalo. Your own go into `~/.literalo/plugins/<id>`, with two files:

```json
{ "name": "Record counter", "description": "Lets agents count records.", "version": "1.0" }
```

```js
// index.js, next to plugin.json
export default {
  start: (host) => ({
    tools: [
      {
        name: "count_records",
        description: "Count the records of the workspace.",
        input: host.z.object({}),
        read: true,
        needs: ["Project:read"],
        run: async (input, caller) => ({ count: (await host.list(caller.owner)).length }),
      },
    ],
  }),
};
```

A plugin can add MCP tools, answer addresses below `/plugins/<id>/`, read and save records, and keep settings. The interface is [packages/shared/plugin.ts](packages/shared/plugin.ts). Plugins run with all rights of Literalo and there is no sandbox, so their code is not loaded before you turn them on. After you change the code, restart Literalo.

## External workspace sync

Use [sync.settings.example.json](sync.settings.example.json) as the template for a private settings file. Start Literalo with `LITERALO_SYNC_FILE=/absolute/path/to/sync.settings.json`. You can also supply the JSON directly in `LITERALO_SYNC`. These settings are read at startup.

- `global` is the default PostgreSQL and S3 target. Put a project's UUID in `projects` and give that entry its own target to override the default. Omit `global` to sync only explicitly configured projects.
- Configure the same namespace, database and bucket on each replica. Use a distinct namespace for each workspace or project target. Imported and pulled records belong to the initial administrator on that installation.
- Use an existing bucket. With an S3 target, records and attachment metadata travel through PostgreSQL and attachment bytes travel through the bucket. Without an S3 target, PostgreSQL carries inline attachments.
- Records pull in the background. Opening a remote-only attachment fetches and caches its bytes. The labels show whether the current version is internal, external, or both. Local writes remain available while services are offline.
- The latest remote commit wins concurrent edits of one record. Prior publications remain in PostgreSQL until the project is deleted. Deleting a project wins over other edits. Accounts stay on each installation unless account sync is enabled. Target changes do not migrate an existing journal or bucket.

For local integration testing, run `task test:sync` with Docker Compose and AWS CLI installed. It provisions the test bucket, runs two replicas, briefly stops the Compose PostgreSQL service, restarts a replica, then brings PostgreSQL back and checks that queued changes arrive. RustFS uses port 9100, its console uses 9101 and PostgreSQL uses 5544. The example credentials are for those loopback development services.

### Account sync

Add `accountsKey` to the `global` target to sync verified users, passwords, passkeys, linked providers, service accounts and avatars. Records are encrypted with this key before they leave the installation. Use the same key, database and namespace everywhere, and store the key safely. `task shared` adds one to `../literalo-shared/sync.settings.json` when it is missing. You can also generate one in **Settings → External sync**, or run:

```sh
openssl rand -base64 32 | tr '+/' '-_' | tr -d '='
```

A new installation started with this file fetches the external administrator and skips setup, so sign in with the existing password. The database must be reachable for that first start. Later starts work offline. Installations that already have different administrators are not merged. Sessions, email links and OAuth tokens never leave an installation. Projects and attachments of all users sync as well. Unlike accounts, projects are not encrypted in the external database, so anyone who operates it can read them.

## Overload and recovery

Literalo limits each signed-in user, each service account owner and all anonymous requests separately, so one flooding client cannot block the others. Requests over a limit get status 429 or 503 with `Retry-After`. Above 75% of its memory limit it refuses new requests until memory recovers. If memory stays above the limit, it stops itself before the system kills it. The default limit is 80% of the available memory, at most 4 GB. Set `LITERALO_MEMORY_MB` to change it.

A small helper process watches the server. When the server ends unexpectedly, even through `kill -9`, the helper writes `literalo-<YYYYMMDD.SSmmm>.recover.db` to the data directory:

- With an external database, the file holds only the changes that were not synced. A normal stop syncs them first and writes the file only if that fails.
- Without an external database, the file is a complete backup.

The next start asks whether to recover the file. Without a terminal it only reports the file. Set `LITERALO_RECOVER=yes` to accept. To recover on another computer, copy the file to an empty data directory, and use the same sync settings if you had any. Missing or damaged databases are rebuilt, and the old files are kept as `*.replaced-*`. Newer records and revoked credentials are never overwritten. Users sign in again after a full recovery.

Recovery files contain password hashes and settings with secrets. Only your system account can read them. Delete `*.recovered.db` files when you no longer need them. The file is not a replacement for regular backups, because it is stored on the same disk.

## Administrator settings

Open **Settings → External sync** to edit the global default or a project override. When `LITERALO_SYNC_FILE` is set, the file controls these settings and the page shows them read-only. Edit the file and restart to change them. Without a file, saved values take precedence for that scope and Reset returns it to server defaults. The form shows the latest PostgreSQL and S3 connection test with its timestamp. The S3 probe requires bucket listing access.

Open **Settings → Email delivery** to choose SMTP, development Mailpit or disabled delivery. SMTP tests verify the connection and credentials without delivering a message. The form shows the latest test. The **Email outbox** tab shows a refreshable summary, including deferred jobs and retry timing.

Saved settings apply on restart. Leave secret fields blank to retain existing credentials. Server settings and test results are stored in the local SQLite databases. Protect the data directory and backups as you would the original settings file.

## Local server lifecycle

`task dev` replaces the managed development instance on port 4312, runs it in the background, and prints its URL. `task dev:stop` stops it. The launcher checks ownership before signaling a listener.

Run `task` to list every command.

- `task shared` creates the shared directory if needed, starts its Compose services, prepares the bucket, then checks, builds, copies and runs the executable. Docker Compose and AWS CLI are required.
- `task shared:quick` builds, stops the previous binary, copies the new one and runs it. Use it after the first `task shared`.
- `task shared:stop` stops the binary from another terminal. Stop the shared containers separately with `docker compose --project-directory ../literalo-shared stop`.

The shared binary runs in your terminal on port 4311. Press Ctrl+C to stop it. Both commands load `app.env`, `sync.settings.json` and the shared `workspace` directory. Running `./literalo` yourself uses none of these.

`task shared:configure` provisions the sibling directory without launching the services. Its existing files are preserved. Edit `sync.settings.json` for replication and `app.env` for server settings. The default application data directory is `../literalo-shared/workspace`. Development logs are in `.literalo-run`. They and the terminal output can contain the private first-run setup link.

| Shared service | Loopback port |
| --- | --- |
| Literalo | 4311 |
| PostgreSQL | 5644 |
| RustFS S3 | 19200 |
| Mailpit SMTP | 1225 |
| Mailpit inbox | 8225 |

The shared stack is configured for a local host. Images are pinned, data uses dedicated volumes, and generated credentials are stored in owner-readable files. Mailpit is enabled for local delivery. Anyone who can access the local inbox can read its messages.
