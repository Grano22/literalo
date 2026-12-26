# 011 External workspace sync

Sync project records through PostgreSQL and attachment bytes through RustFS or another S3-compatible bucket. Configure a default target and optional per-project overrides on the server. Replica installations share an explicit namespace.

Local saves commit with a sync outbox row. A background worker retries publication and pulls ordered remote changes. The UI shows record and attachment availability. Remote attachments download and cache on demand.

Concurrent edits to the same record resolve in remote commit order. The journal retains prior published versions. Existing local changes seed the initial sync. Account data stays local unless account sync is enabled, see [017](017-account-sync.md).

Verified against the Compose PostgreSQL and RustFS containers. The integration test checks the default and override routes, bidirectional updates, a lazy download and its cache, authenticated file access, and durable publication after an outage and restart.
