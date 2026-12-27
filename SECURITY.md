# Security

## Report a problem

Please report it privately, through [Report a vulnerability](../../security/advisories/new) in the Security tab. Do not open a public issue.

Tell us what an attacker can do, how you did it, and which version you used. Do not send real data of other people.

## Supported versions

Only the [latest release](../../releases/latest) gets fixes.

## What we do

- Each push is scanned for secrets, malware, known vulnerabilities, hidden characters, unsafe code and insecure workflows. Nothing is released before all scans pass.
- Actions, images and scanners are pinned by their hash. Dependabot proposes updates after a week, and security updates at once.
- Every release has checksums in `SHA256SUMS`. From version 0.2.0 on, every file has a GPG signature, made with [this key](.github/signing-key.asc).

Literalo is made for your own computer and listens only there. Reports about an installation that somebody opened to the internet without protection are welcome as ideas, but they are no vulnerabilities.
