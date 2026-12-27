# 067 Signed releases

Status — Implemented, waits for the key of the maintainer

## Request

"add also signing a binary by me and gpg"

## Who and why

People who download Literalo and want to know that a file comes from its maintainer and was not changed.

## Acceptance criteria

- [x] Each file of a release has a GPG signature beside it, `<file>.asc`, also the checksums.
- [x] One command makes the key with the name and address of the maintainer, and gives GitHub what it needs.
- [x] The main key has a passphrase and never leaves the computer of the maintainer. GitHub has a part that can only sign, and only runs for `main` can use it.
- [x] The signatures are checked with the public key of the repository before anything is published.
- [x] Without a key, a release fails at its start and says what to do. Nothing is published unsigned.
- [x] The README says how to check a file.

## Decisions and open questions

- The maintainer runs `npm run signing`. Nobody else, and no agent, should choose the passphrase.
- The part for signing is valid for two years, the main key for five. Then the key has to be renewed.
- GitHub also has the passphrase, because it has to unlock its part. The passphrase should not be used anywhere else.
- `node scripts/signing.mjs sign <file…>` signs with the own keyring, for files that were made without GitHub.
- This is not what macOS and Windows ask for. They need certificates that cost money, so their warnings stay.

## Verification

- `bun test ./tests/signing.test.mjs` makes a key in a folder of its own, signs, and checks that the exported part has no main key, and that a changed file, another key and a wrong passphrase are refused.
- A key made with GPG 2.5 on macOS signed files with GPG 2.4 on Linux, as in CI. Without a key, the command failed.

Gaps: the first signed release comes after the maintainer made the key. The questions of `npm run signing` and the settings it makes on GitHub were not tried, because that needs the real key.

## Learned

- GPG reads the passphrase and the key from the same input. An import with both loses the first line of the key.
