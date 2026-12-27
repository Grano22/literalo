# Sync and recovery

How data gets to other installations, and what happens when something breaks.

## External workspace sync

Use [sync.settings.example.json](../sync.settings.example.json) as the template for a private settings file. Start Literalo with `LITERALO_SYNC_FILE=/absolute/path/to/sync.settings.json`. You can also supply the JSON directly in `LITERALO_SYNC`. These settings are read at startup.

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
