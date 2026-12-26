# Literalo decisions to revisit

- The first-run administrator owns imported records. Workspaces are private per account. The application remains loopback-only. Decide how sharing and deployment should work before exposing it on a network. Keep the same host and port for authentication callbacks and email links.
- Project selection matches an exact absolute working directory on a separate Locations line. Newest match wins. Decide whether to resolve symlinks or search parent directories.
- Latest means creation order. Feature versions and ticket references are free text. Short IDs are display hints. Only discussion-to-ticket links use validated IDs.
- Ticket moves allow any status transition. Undo creates a compensating revision and refuses to overwrite later edits.
- The first line of server output is the address to open. The launcher and tests rely on it. Print anything else after it.
- Account sync requires the same accountsKey on every installation. Losing it makes the external accounts unreadable. Decide on key rotation.
- Member projects sync only with account sync, in the plaintext stream `<namespace>/members`. Decide whether project data should be encrypted like accounts.
- Projects support one logo, one brand book and up to eight pictures. Existing project attachments remain readable. Threads and replies accept one attachment. Each file is limited to 512 KiB. Every refresh loads the full workspace. Inbox history retains earlier content. Decide on retention, pagination, separate file storage and responsive image variants.
- English is the only locale. Interface text is extracted to locales/messages.xlf. Choose the next language, how a user selects it, and how to localize email templates. Public indexing stays disabled for private workspace data.
- Governance, costs, market data, LLM integrations and signed cross-platform releases remain open.
- The local build targets the host platform. Bun embeds the Angular browser directory as browser/ and ignores project .env and bunfig.toml files at launch. Use explicit environment variables for PORT and LITERALO_HOME.
- Project Owner is optional and stores a verified account ID. Account search returns at most 10 verified matches; exact owner lookups are restricted to at most 20 requested IDs per request.
