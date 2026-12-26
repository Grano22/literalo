# Literalo decisions to revisit

- The first-run administrator owns imported records. Workspaces are private per account. The application remains loopback-only. Decide how sharing and deployment should work before exposing it on a network. Keep the same host and port for authentication callbacks and email links.
- Project selection matches an exact absolute working directory on a separate Locations line. Newest match wins. Decide whether to resolve symlinks or search parent directories.
- Latest means creation order. Feature versions and ticket references are free text. Short IDs are display hints. Only discussion-to-ticket links use validated IDs.
- Ticket moves allow any status transition. Undo creates a compensating revision and refuses to overwrite later edits.
- The first line of server output is the address to open. The launcher and tests rely on it. Print anything else after it.
- Account sync requires the same accountsKey on every installation. Losing it makes the external accounts unreadable. Decide on key rotation.
- Member projects sync only with account sync, in the plaintext stream `<namespace>/members`. Decide whether project data should be encrypted like accounts.
- Limits are 30 requests per second with bursts of 120 per user, 16 event streams per user, 512 streams in total and 200 pending saves. Clients must handle 429 and 503 with `Retry-After`. Decide on these numbers after real use.
- A retry with an old request key is recognized for the last 1000 saves. Older keys are answered by the revision check.
- Recovery files use the requested name without hours and minutes, so names do not sort by time. The time inside the file decides.
- Unsynced changes recovered from a file count as offline edits. For the same record they replace an external version, as any reconnecting installation does.
- Exit code 70 means Literalo stopped itself because memory was exhausted. Supervisors that end the whole process group at once also end the helper, so no recovery file appears then.
- Projects support one logo, one brand book and up to eight pictures. Existing project attachments remain readable. Threads and replies accept one attachment. Each file is limited to 512 KiB. Every refresh loads the full workspace. Inbox history retains earlier content. Decide on retention, pagination, separate file storage and responsive image variants.
- English is the only locale. Interface text is extracted to locales/messages.xlf. Choose the next language, how a user selects it, and how to localize email templates. Public indexing stays disabled for private workspace data.
- Governance, costs, market data, LLM integrations and signed cross-platform releases remain open.
- The local build targets the host platform. Bun embeds the Angular browser directory as browser/ and ignores project .env and bunfig.toml files at launch. Use explicit environment variables for PORT and LITERALO_HOME.
- Project Owner is optional and stores a verified account ID. Account search returns at most 10 verified matches; exact owner lookups are restricted to at most 20 requested IDs per request.
