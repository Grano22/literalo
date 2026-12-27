# Setup and accounts

How to run Literalo for yourself or a team, and connect mail and sign-in.

## Local workspace

Run `npm start` or the standalone executable. The default origin is [localhost:4310](http://localhost:4310) on IPv4 loopback. Keep the hostname for passkeys. Override the port and data directory with `PORT` and `LITERALO_HOME`. On first startup, choose a password through the private administrator link. No shared password is issued. Set `LITERALO_ADMIN_EMAIL` before first startup to use a real mailbox. The offline fallback `admin@literalo.invalid` cannot receive email or reset links. Keep its credentials safe and register a backup passkey.

Before upgrading, stop older processes and back up the data directory (default `~/.literalo`). On first use, existing records in `workspace.sqlite` are copied once to the administrator's workspace. The original database remains unchanged. Later edits in the old application will not sync. Keep `accounts.sqlite` and `workspaces.sqlite` together in backups, including SQLite WAL files if present. Protect access to these files and the terminal. The local service assumes a trusted computer.

### Mail and identity providers

Set server environment variables as shown in [.env.example](../.env.example). Registration by email and password reset require configured SMTP or development Mailpit. For real delivery set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM`. SMTP requires TLS, with implicit TLS on port 465 and STARTTLS otherwise. Do not mix test and real credentials or data directories.

- Google requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Register `http://localhost:4310/api/auth/callback/google` with the provider.
- OpenID Connect SSO requires `OIDC_DISCOVERY_URL` (HTTPS), `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`. Register `http://localhost:4310/api/auth/callback/sso`. Use a trusted provider with discovery, signed ID tokens, PKCE and a verified email claim.
- Match the callback port to the running server. Automatic account linking is disabled. Credentials stay on the server. This build is intended for loopback use.

### Email delivery

[Mustache templates](../features/accounts/server/templates.ts) render HTML and plain text. SQLite triggers write creation and password notifications in the same transaction as the account change. Verification and reset callbacks also enqueue messages. The embedded worker leases up to three pending messages at a time and retries with backoff and jitter. An expired lease is eligible for recovery after restart. The worker deletes a message only after SMTP accepts it. This provides at-least-once handoff while the service runs and SMTP eventually succeeds. A crash after acceptance can produce a duplicate with the same Message-ID. Recipient inbox delivery depends on the mail provider.

Run `task test:accounts` with Chrome, Docker and free port 4398 for the isolated authentication, email, migration, access-control and retry tests. It uses synthetic addresses and leaves test messages in the development inbox.

## Administrator settings

Open **Settings → External sync** to edit the global default or a project override. When `LITERALO_SYNC_FILE` is set, the file controls these settings and the page shows them read-only. Edit the file and restart to change them. Without a file, saved values take precedence for that scope and Reset returns it to server defaults. The form shows the latest PostgreSQL and S3 connection test with its timestamp. The S3 probe requires bucket listing access.

Open **Settings → Email delivery** to choose SMTP, development Mailpit or disabled delivery. SMTP tests verify the connection and credentials without delivering a message. The form shows the latest test. The **Email outbox** tab shows a refreshable summary, including deferred jobs and retry timing.

Saved settings apply on restart. Leave secret fields blank to retain existing credentials. Server settings and test results are stored in the local SQLite databases. Protect the data directory and backups as you would the original settings file.
