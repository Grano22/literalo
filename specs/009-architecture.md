# 009 Vertical slices

## Scope

Organize accounts and workspace by feature, with explicit server and browser entry points. Keep project editing controls together inside the workspace. Keep shared contracts independent of runtime code.

## Acceptance criteria

- Server and Angular bootstrap files compose features.
- Workspace persistence, inbox and RPC live together and receive account validation through an injected function.
- An automated check rejects cross-feature imports, browser/server imports and dependencies from shared contracts into runtime code.
- Existing account, workspace and standalone tests pass.

## Layout and enforcement

- `features/accounts` contains authentication, account screens and the mail outbox.
- `features/workspace` contains the workspace store, RPC, inbox and browser flows. Project-specific controls live under `web/projects`.
- `packages/shared` is the dependency-free boundary between application runtimes, with Zod contracts.
- Run `npm run test:architecture` independently. `npm run check` also runs it. The guard parses TypeScript imports and resolves them with the project configuration.
