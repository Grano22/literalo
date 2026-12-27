# Development

How to run, test and build Literalo from its source.

## Development with email

Run `npm ci` with Node 26 and npm 12, then `task dev` with Docker Compose and Go Task v3. This starts Literalo at [localhost:4312](http://localhost:4312) with a separate `.dev-workspace` directory and [Mailpit](http://127.0.0.1:8125). The development administrator is `admin@literalo.test`. Use the one-time setup link printed in the terminal to set its password. Keep this link private. Restarting before setup generates a fresh link.

Use **Create account** and check Mailpit for the verification link. Click your name in the header to enroll or remove passkeys, update a password and sign out. **Forgot password?** sends a single-use link valid for 30 minutes. Use the same computer and port to open links. The inbox accepts SMTP on 127.0.0.1 port 1125. Anyone with local access to Mailpit can read its messages and use its reset links. Use test identities only. Stop Mailpit with `docker compose stop mailpit`.

## Local server lifecycle

`task dev` replaces the managed development instance on port 4312, runs it in the background, and prints its URL. `task dev:stop` stops it. The launcher checks ownership before signaling a listener.

Run `task` to list every command.

- `task shared` creates the shared directory if needed, starts its Compose services, prepares the bucket, then checks, builds, copies and runs the executable. Docker Compose and AWS CLI are required.
- `task shared:quick` builds, stops the previous binary, copies the new one and runs it. Use it after the first `task shared`.
- `task shared:stop` stops the binary from another terminal. Stop the shared containers separately with `docker compose --project-directory ../literalo-shared stop`.

The shared binary runs in your terminal on port 4311. Press Ctrl+C to stop it. Both commands load `app.env`, `sync.settings.json` and the shared `workspace` directory. Running `./literalo` yourself uses none of these.

`task shared:configure` provisions the sibling directory without launching the services. Its existing files are preserved. Edit `sync.settings.json` for replication and `app.env` for server settings. The default application data directory is `../literalo-shared/workspace`. Development logs are in `.literalo-run`. They and the terminal output can contain the private first-run setup link.

| Shared service | Loopback port |
| -------------- | ------------- |
| Literalo       | 4311          |
| PostgreSQL     | 5644          |
| RustFS S3      | 19200         |
| Mailpit SMTP   | 1225          |
| Mailpit inbox  | 8225          |

The shared stack is configured for a local host. Images are pinned, data uses dedicated volumes, and generated credentials are stored in owner-readable files. Mailpit is enabled for local delivery. Anyone who can access the local inbox can read its messages.

## Project selection

Create a project to unlock its dashboards. Enter absolute project paths one per line in Locations. To start from a project directory after building, run the installed node_modules/.bin/bun with the absolute path to server.ts from that directory.

Run `npm run check` for TypeScript and `npm test` for the Angular build and Chrome smoke test. The test needs Google Chrome and port 4397. It creates a temporary workspace and removes it on exit.

See [design](../design.md) and [open decisions](../to_decide.md).

## Standalone executable

With Go Task v3 installed, run the following from the repository after `npm ci`.

```sh
task create:binary
./bin/literalo
```

Copy the executable alone to another directory on a compatible machine. Run it from a registered project directory to open its portfolio. Otherwise the app starts on Projects. The executable includes Bun and the built frontend. Your workspace stays in the user data directory. Set PORT or LITERALO_HOME in the shell when needed.

Run `task test:binary` to rebuild and test a standalone copy in Chrome.

## Localization

Mark template text with `i18n` and strings in code with `$localize`. `npm run check` reports text that is not marked, and `node tests/i18n.mjs --fix` marks the simple cases. Run `npm run i18n:extract` after changing text to update `locales/messages.xlf`.

## Feature development

Start with the [specification index](../specs/README.md). Record each request and acceptance criteria before implementation. Update the spec with test results and outstanding decisions when the work is complete.
