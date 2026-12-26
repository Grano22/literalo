# 019 Overload protection and recovery files

Status — Implemented

## Request

Survive floods of traffic. Add leaky bucket rate limits, bounded pools with backpressure and circuit breakers where they are missing, and give the process priority when memory runs out. The database must survive at all cost. When the process dies with changes that did not reach the external database, leave `literalo-<YYYYMMDD.SSmmm>.recover.db` with those changes, or with all data when no external database is set up. On the next start, notice the file and ask whether to recover it. Prove this with a stress test.

## Acceptance criteria

- [x] One client flooding the server gets 429 with `Retry-After` while other users keep working.
- [x] Concurrent requests, waiting requests, request bodies held in memory, event streams and pending saves are all bounded. Excess requests get 503 with `Retry-After`.
- [x] Repeated PostgreSQL and S3 failures open a circuit breaker that probes again with increasing delays. A hanging connection times out.
- [x] Above the memory limit the server refuses requests. If memory stays critical it stops itself before the system kills it.
- [x] Every save reported as saved is present after `kill -9` under load.
- [x] After any unexpected end, including `kill -9`, a recovery file appears. It holds only unsynced changes with an external database, and all data without one.
- [x] A normal stop first tries to sync. It leaves a recovery file only if changes for the external database remain.
- [x] The next start lists recovery files and asks before recovering. Without a terminal it reports the file, and `LITERALO_RECOVER=yes` accepts.
- [x] Recovery works in an empty data directory and with damaged databases, which are kept aside. It never replaces newer records or restores revoked credentials.
- [x] Recovery files are readable only by the account running Literalo, and repeated crashes do not fill the disk.

## Decisions

- A small helper process holds a pipe to the server and writes the file when the server is gone. This also covers `kill -9`, which the server cannot handle itself. If the whole process group is killed at once, no file appears, but the databases still hold every committed change.
- The file name follows the request: year, month, day, then seconds and milliseconds. The full time is stored inside.
- All clients connect from this computer, so limits apply per signed-in user, per service account owner and to all anonymous requests together.
- Login sessions, email links and rate limit counters are not backed up. Users sign in again after a full recovery.
- A recovered file is renamed to `.recovered.db`, never deleted.
- Email delivery already had bounded concurrency, leases and increasing delays, so it has no separate breaker.
- Lower out-of-memory priority needs Linux and privileges. Elsewhere the memory limit protects the process.

## Remaining gaps

- With an external database, email server settings are included, but sessions, pending emails, unverified registrations and OAuth tokens are not.
- The recovery question appears in the terminal, not in the browser.
- The file is on the same disk as the databases. A full or broken disk can prevent it.

## Verification

`task test:stress` runs unit tests with a fake clock, then `tests/stress.mjs` and `tests/recovery.mjs` against the executable. They cover floods, large bodies, stream limits, `kill -9` during writes, exhausted memory, full and partial recovery, damaged databases, revoked credentials, another administrator's file, a database outage and the terminal question. Without an argument the same files test the source.
