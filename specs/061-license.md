# 061 License

Status — Implemented

## Request

"Add apache 2.0 licensing"

## Who and why

Everybody who wants to use, change or share Literalo.

## Acceptance criteria

- [x] The repository has the full text of the Apache License 2.0, and `package.json` names it.
- [x] Releases contain the license, the notice, and the licenses of everything that is in the executable.

## Decisions and open questions

- The skills for agents keep the MIT license that was asked for in 052, so they fit into any repository.
- The notice names "Literalo contributors" as the holder, like the license of the skills. Change it there if a person or a company should be named.
- Bun links JavaScriptCore, which has the LGPL-2 license. The list of licenses says how to get and relink it.

## Verification

- The text of `LICENSE` is the official file from apache.org.
- `node scripts/licenses.mjs` lists the packages, the fonts and the icons. No package has a license that forbids this use.

## Learned

- Development tools are not in the executable, so they are not in the list.
