# 002 Standalone executable

Status — Implemented

## Request

Build Literalo with `task create:binary` and run the local workspace from a project directory.

## Acceptance criteria

- [x] The task builds the Angular application and produces one native executable.
- [x] A copy in a temporary directory serves the UI and static resources without the repository, external runtimes or installed dependencies.
- [x] The private launch link, live updates, saves and persistence work in the executable.
- [x] Starting in a registered project directory opens its portfolio. Otherwise Projects opens.

## Decisions and open questions

Build for the host platform. Keep mutable SQLite data outside the executable. Signing for distribution and cross-compilation are outside this request.

## Verification

Run `task test:binary` with Chrome installed.

Passed on macOS ARM64 with Bun 1.5.0. Both `npm test` and `task test:binary` passed. The binary test copies the executable to a temporary directory, clears PATH and runs the browser workflow across two launches.
