# Literalo "your product management helper" - agent main instructions

> If you don't recognise any of terms/standards, use web fetch to find out

Project overal design is here: `./design.md`, visit it only when you need to understand core principles.

## Tech stack

* Angular (Web)
* Bun
* bunqueue internal workers (embedded)
* kysely as a type-safe TypeScript SQL query builder

## Architecture

* Use Inbox pattern for ensuring every message will be processed in the embedded db
* Use trasnaction compensaction
* use Vertical Sliced Architecture
* "no-boundary" DX
* packages/shared with Zod schemas
* oRPC or tRPC. Wxplicit contract object in packages/shared rather than inferring from the server instance, oRPC works cleanly with Bun.serve() or Elysia via standard Fetch API handlers and gives you client.issues.move({ id, status }) with built-in OpenAPI support.
* Wrap the EventSource or WebSocket stream in an Angular service using toSignal() or a signal() state store so incoming board updates reactively update the UI without zone overhead.
* In-process pub/sub + SSE. Because your API and static frontend run in the same Bun process, you can use a simple EventEmitter (or EventTarget) to broadcast state changes from RPC mutations directly to an SSE (/events) or native Bun.serve() WebSocket endpoint.

## Coding guidelines

* While using the framework features try to write framework **Agnostic** code to preserve easy migration to another framework
* Keep code secure (security from day one, zero trust), examples:
  * against:
    * XSS (keep channels secure between HTML, CSS, URL, Javascript etc)
    * Server Template Injection
    * Server side request forgery
    * IDOR (ensure who is the user, always protect)
    * SQL Injection (Always bind, avoid dynamic queries, even if needed guard them so hard)
  * harden browser security:
    * CSP Level 3, including:
      * Embedding & Execution Directives
      * Granular CSP Style Directives
    * CQRS headers
    * Per-Document Cross-Origin Isolation (Document-Isolation-Policy)
    * Subresource & Response Isolation Mechanisms
      * Cross-Origin-Resource-Policy (CORP)
      * Opaque Response Blocking (ORB — supersedes CORB)
    * Fetch Metadata (Sec-Fetch-*), Cookie Partitioning & SRI
    * Cookie Isolation & Partitioning (Set-Cookie)
    * Supply-Chain & Subresource Integrity Enforcement
    * Strict MIME Type Enforcement (X-Content-Type-Options: nosniff)
    * HSTS (Strict-Transport-Security) & Preload
    * User-Agent Client Hints (Sec-CH-UA-*)
    * CSRF
      * Secure also against:
        * Attribute Selector Brute-Forcing
        * Font Ligature & unicode-range Keylogging
        * Scroll-to-Text (#:~:text=) + Lazy-Loading Oracle
    * Keep sensitive values secure
      * Keep Secrets Out of DOM Attributes
      * :visited History Sniffing Protections
    * General access good practises:
      * Origin-Trial & Permissions-Policy Unload Restrictions
* Keep the code optimized for high performance:
  * Avoid false sharing (Padding)
  * Use SIMD where applicable
* Catch the hyrum's law invisible contract that code brings, write them for `<project-roo>/to_decide.md`
* Keep code minimal as possible, do not overengineer
* Use localization i18n
* Use multiple image sources for one image including modern standards: .avif, .webp, .png, .jp(e)g
* Use good SEO and accessiblity (A11y)
  * WCAG 2.2 Level AA
  * WAI-ARIA
* Use good GEO
  * Claude-SearchBot (Anthropic search crawler)
  * /llms.txt
  * /robots.txt (RFC 9309)
  * Use application/ld+json for resources
  * Machine-readable discovery for Markdown - `<link rel="alternate" type="text/markdown" href="...">`
  * /410.html


### Javascript

Use JS modern features such as:

### Angular

* Signal Forms

## Spec-driven development

- For each requested feature or behavior change, read design.md and related specs first. Record the request in specs/ before changing application code. Update the existing feature spec or create a numbered Markdown file using specs/template.md and link it in specs/README.md.
- Capture the user's intent, observable acceptance criteria, constraints and open decisions. Keep assumptions distinct from requested behavior. Keep design.md aligned when product scope changes.
- If the user asks only to note an idea, keep it proposed. For implementation requests, continue through code and tests in the same turn. Add or update tests for acceptance criteria and run relevant checks.
- Update the spec and index with actual status, verification commands and outstanding gaps. Record implicit contracts in to_decide.md.
- Keep server and browser code in `features/<feature>/{server,web}`. Compose features through public entry points and run `npm run check` to enforce import boundaries.

## Security CI

`.github/workflows/security.yml` runs on every push, on pull requests and weekly. It scans for secrets (gitleaks), malware (ClamAV), known vulnerabilities (OSV-Scanner), hidden Unicode and unsafe JavaScript and TypeScript (`scripts/content.mjs`), and insecure workflow configuration (zizmor).

- Every ```` ```js ```` and ```` ```ts ```` block must parse on its own, because unparseable snippets cannot be scanned and fail the build.
- Use only official sources, pinned immutably: actions by commit SHA, binaries by SHA-256, npm packages by the integrity hashes of `package-lock.json`, images by digest.
- Dependabot updates everything except the gitleaks and OSV-Scanner binaries. Update their `version` and `sums` together in `scripts/scanner.mjs`, using the checksums file of the official release, and prefer releases older than 7 days.
- `npm ci` turns on `.githooks/pre-commit`, which runs gitleaks on what is staged. Never skip it with `--no-verify`.

## Releases

Every push to `main` with a new version in `CHANGELOG.md` is released by `.github/workflows/release.yml`, with binaries and the section of that version as release notes.

- Run `npm run changelog` before a push that has features or fixes. It collects the commits since the last version and raises it by the table below. Make the text understandable for people who use Literalo, and commit it as `🏷️ release: 0.2.0`.
- A push with features or fixes that are in no version fails. A push without them, such as documentation, releases nothing.
- Never change the section of a version that was released.
- Every file of a release is signed with GPG by `scripts/signing.mjs`. A release without the key fails. Never put a private key or passphrase into a file, a log or a command line.

## Git Conventions

Commit each completed change separately after verification. Use `{{emoji}} {{conventional-prefix}}({{id}}): {{short-description}}` with the corresponding specification number, for example `✨ feat(003): style forms and mark required fields`. Stage only the files for that change. Use gitmoji.

### Standard types

| Prefix | Role | Emoji | SemVer bump |
|---|---|---|---|
| `feat` | New feature | ✨ | MINOR |
| `fix` | Bug fix | 🐛 | PATCH |
| `docs` | Documentation-only changes | 📚 / 📝 | none |
| `style` | Formatting, whitespace, semicolons, with no logic change | 🎨 | none |
| `refactor` | Restructuring without a new feature or a bug fix | ♻️ | none |
| `perf` | Performance improvements | ⚡ | none |
| `test` | Adding or correcting tests | ✅ | none |
| `build` | Build system, dependencies, tooling | 🏗️ | none |
| `ci` | CI/CD configuration and scripts | 👷 | none |
| `chore` | Maintenance that doesn't touch src or tests, such as `.gitignore` | 🧹 | none |
| `revert` | Reverts a previous commit | ⏪ | none |

### Extended types

| Prefix | Role | Emoji |
|---|---|---|
| `ops` | Infrastructure, IaC, deployment, monitoring, backups | 🚀 |
| `security` | Security fixes | 🔒 |
| `deps` | Dependency updates | ⬆️ |
| `config` | Configuration changes | 🔧 |
| `release` | Version and release changes | 🏷️ |
| `hotfix` | Critical production fix | 🚑 |
| `ui` | UI/UX improvements | 💄 |
| `i18n` | Internationalization | 🌐 |
| `a11y` | Accessibility | ♿ |
| `snapshot` | Snapshot updates | 📸 |
| `experiment` | Experimental changes | 🧪 |

### Special markers

| Marker | Role | Emoji |
|---|---|---|
| `!` after type or scope | Breaking change, for example `feat(api)!: remove endpoint` | 💥 |
| `BREAKING CHANGE:` footer | Breaking change described in the footer | 💥 |
| `chore: init` | Initial commit | 🎉 |
| `(scope)` | Optional area of the codebase, for example `fix(parser):` | none |
