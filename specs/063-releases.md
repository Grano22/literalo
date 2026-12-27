# 063 Releases

Status — Implemented

## Request

"releasing after each push to master a binary should be with release notes", "for release notes collect changelog.md, just take the part for particular version"

## Who and why

People who want to run Literalo without building it.

## Acceptance criteria

- [x] A push to `main` with a new version in `CHANGELOG.md` creates a GitHub release with this version.
- [x] Its notes are the section of this version, and nothing else.
- [x] It has executables for macOS on ARM, and for Linux on x64 and ARM, with licenses and checksums.
- [x] It is only published when all tests and security checks passed, and each executable was started and tested on its own system.
- [x] `npm run changelog` writes the next section from the commits, and raises the version by the types in `AGENTS.md`.

## Decisions and open questions

- The branch is called `main` here, not master.
- A push that brings features or fixes without a new version fails and names them. A push with only documentation, tests or packages releases nothing, because `AGENTS.md` says that these do not raise the version.
- Before 1.0.0, a breaking change raises the second number.
- Open: executables for Windows and for Macs with Intel. Nobody has tried Literalo on Windows.
- Open: notarization by Apple needs a paid developer account. Until then, the README says what to do.

## Verification

- `bun test ./tests/release.test.mjs`: versions, sections and notes.
- In a clean Linux container: building the executable, testing it, and all answers of `scripts/changelog.mjs release`: a new version, nothing to release, and a forgotten version.

Gaps: publishing itself can only be tried on GitHub.

## Learned

- GitHub keeps only the newest waiting run of a group. A push that was skipped is part of the next release, because the notes come from the file.
