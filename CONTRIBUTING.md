# Contributing to Literalo

Thank you for helping. This page shows how a change gets into Literalo.

## Set up

You need Node 26, npm 12 and Google Chrome. [Task](https://taskfile.dev) and Docker are only needed for local email and the sync tests.

```sh
npm ci            # also turns on the check for secrets before each commit
npm start         # http://localhost:4310
npm run check     # types, boundaries between features, translations
npm run test:unit # quick tests
npm test          # the whole application in Chrome
```

More is in [Development](docs/development.md).

## From an idea to a pull request

1. **Write it down first.** Copy [specs/template.md](specs/template.md) to `specs/NNN-name.md` with the next number, and add it to the [index](specs/README.md). Describe who needs it and how one can see that it works.
2. **Build it** in `features/<feature>/{server,web}`. Features only use what others offer in their `index.ts`.
3. **Prove it.** Every acceptance criterion has a test. Write into the specification how you verified it and what is still missing.
4. **Commit it.** One commit for each change, with a [gitmoji](https://gitmoji.dev), a type and the number of the specification.

```text
✨ feat(060): unlock PDF files with a password on boards
🐛 fix(041): keep the grid sharp when zooming
📚 docs(064): explain how to connect an agent
```

[AGENTS.md](AGENTS.md) has all types and the rules for the code. They are the same for people and agents.

## Rules for the code

- **Little code.** Solve what the specification asks for, and nothing that might be needed one day.
- **Safe from the first day.** Check who asks for every record, bind every SQL value, and never write HTML from users.
- **For everyone.** WCAG 2.2 AA, the keyboard, and text that can be translated: `i18n` in templates, `$localize` in code.
- **Fast.** `npm run test:speed` fails when a board gets slower than its limits.

## Checks

Pull requests run the same checks as releases:

| Check                                  | Run it yourself                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| Types, boundaries, translations, tests | `npm run check && npm run test:unit`                                            |
| Small screens                          | `npm run test:responsive`                                                       |
| Secrets                                | `node scripts/scanner.mjs gitleaks git --redact`                                |
| Known vulnerabilities                  | `node scripts/scanner.mjs osv-scanner scan source --lockfile package-lock.json` |
| Hidden characters, unsafe JavaScript   | `node scripts/content.mjs`                                                      |
| Malware                                | `docker compose -f .github/security/compose.yaml run --rm clamav`               |
| Workflows                              | `docker compose -f .github/security/compose.yaml run --rm zizmor`               |

> [!NOTE]
> The hook before a commit stops you when a secret is in it. If it is a false alarm, end the line with the comment `gitleaks:allow` and say why. A real secret that was ever pushed must be revoked, removing it is not enough.

## Releases

Every push to `main` with a new version in [CHANGELOG.md](CHANGELOG.md) becomes a release.

```sh
npm run changelog   # writes the next section from the commits
```

Read the section, make it understandable for people who use Literalo, and commit it as `🏷️ release: 0.2.0`. The release shows exactly this text.

Every file of a release is signed with GPG. Whoever maintains the repository sets this up once, in their own terminal, with GPG and the GitHub CLI:

```sh
npm run signing     # asks for a new passphrase
git add .github/signing-key.asc
```

The main key stays on that computer. GitHub gets a part of it that can only sign, for two years, and only for `main`. If it leaks, revoke it with the main key, delete the file and run the command again.

When a push adds a feature or a fix without a new version, the release fails and tells you which changes are missing in the changelog.

## License

You agree that your contribution has the [Apache License 2.0](LICENSE).
