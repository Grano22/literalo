# 062 Security checks

Status — Implemented

## Request

"add github ci for security: clam av, cve scanner, dependabot auto pr creating for updates", "add also gitleaks in the precommit hook, check if nothing will leak", and `AGENTS.md` for JavaScript and TypeScript instead of Python.

## Who and why

Everybody who trusts Literalo with data, and those who maintain it.

## Acceptance criteria

- [x] Each push, each pull request and each week, the repository is scanned for secrets, malware, known vulnerabilities, hidden characters, unsafe JavaScript and TypeScript, and insecure workflows.
- [x] A finding fails the check, and nothing is released.
- [x] Dependabot opens pull requests for npm packages, actions and images. New versions wait 7 days, security updates do not.
- [x] A commit with a secret is stopped on the computer, with the same version of gitleaks as in CI.
- [x] Pull requests run types, boundaries, translations and tests.
- [x] The history so far has no secrets.

## Decisions and open questions

- Everything is pinned: actions by commit, images by digest, scanners by SHA-256.
- `scripts/scanner.mjs` holds the versions of the scanners once, for CI and for the hook.
- The unsafe code check reads the syntax with TypeScript, which is already there. It finds `eval`, HTML that nobody cleaned, shells with built text, and certificates that are not checked.
- ClamAV also scans the installed packages, before any of their scripts run.
- `npm ci` turns the hook on. Git does not allow a repository to do that by itself.

## Verification

- gitleaks over all 77 commits: no leaks. OSV-Scanner over 614 packages: no issues. ClamAV over 37,633 files: none infected, and its harmless test virus is found.
- zizmor over the workflows: no findings.
- The hook stopped a made-up GitHub token in a test repository, and let a clean commit pass.
- `bun test ./tests/release.test.mjs`: what the content check finds, and what it leaves alone.
- All steps of `check.yml` ran in a clean Linux container with Node 26.

Gaps: the workflows have not run on GitHub yet, because the repository has no remote. The tests in Chrome do not run in CI.

## Learned

- Run the steps of CI in a clean container before the first push. It showed that tests need `bun` on the path, and that Bun makes a folder in an empty home on Linux.
- macOS does not tell `agents.md` from `AGENTS.md`, so agents read such a file as their instructions.
