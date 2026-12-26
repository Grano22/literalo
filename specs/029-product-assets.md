# 029 Product assets

Status — Implemented

## Request

The project portfolio gets a View assets button that opens the assets of the product, with breadcrumbs Projects, product, Assets. There, files are uploaded with a license, fetched from a URL or imported from a ZIP file.

## Who and why

People and agents who use pictures, icons, fonts and documents in a product and must know later where each came from and whether it may be used.

## Acceptance criteria

- [x] The portfolio has a View assets button with the number of assets. The page has its own address and breadcrumbs, and so does each asset.
- [x] Files are added by choosing or dropping them, from a URL, or from a ZIP file. They are checked and listed first, and saved after the license is set.
- [x] A license is chosen from common ones or typed. Author and source are optional, and the source of a fetched file is filled in.
- [x] Assets without a license, or without the author a license demands, are marked and can be listed alone.
- [x] Files that cannot be used are named with the reason, and do not stop the others.
- [x] Details are edited in place. An asset can be downloaded, and deleted after a confirmation.
- [x] Fetching never reaches this computer or its network, also not through redirects or names that point there.
- [x] Agents list, read and save assets with permissions of their own. File contents come only on request.

## Decisions and open questions

- Assets are records of their own. Logo, pictures and brand book stay in the project, because the portfolio shows them. Decide whether they should move.
- One file has up to 2 MiB, a ZIP file up to 20 MiB and 100 files. Larger media belong in external storage.
- The type of a file is read from its content, not from its name or from what a server claims.
- Literalo records licenses but does not judge them. This is no legal advice.
- Agents cannot delete assets yet.

## Verification

`npm run check`, `fetch-file.test.ts` (a local TLS server: redirects, sizes, certificates and refused addresses), `tests/unzip.test.mjs` (folders, bombs, encryption, types), the Chrome smoke test (`asset-smoke.mjs`), `tests/agents.mjs` (saving without the content, permissions), `tests/sync.mjs` (an asset on two installations) and the MCP and accounts suites. Fetching a real public address was not tested, because the tests stay offline.

## Learned

Lists would send every file on every refresh. Assets therefore carry a hash instead of their content, and the content has its own address.
