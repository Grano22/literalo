# 064 README

Status — Implemented

## Request

"add professional README.md with screenshots, github alerts, nice formatting, examples, guidelines, badges for license etc", "as first thing you can record also gif while using this, you can use test project for that"

## Who and why

People who see Literalo for the first time and decide whether to try it.

## Acceptance criteria

- [x] The first thing one sees is a recording of Literalo in use.
- [x] The README tells what it is for, how to start it, what it can do with pictures, and how to connect an agent.
- [x] Badges, alerts and links work on GitHub without the name of the repository.
- [x] Guidelines for contributing and for reporting security problems have their own pages.
- [x] No instruction of the old README is lost.

## Decisions and open questions

- The pictures show a made-up product, "Nimbus", and made-up people. `npm run screenshots` takes them again when the interface changes.
- The details of the old README are in `docs`, word for word.

## Verification

- `npm run screenshots`: seven pictures and a recording of 16 seconds with less than 2 MB, which were looked at.
- All links between the files lead to files that exist.

Gaps: the badge of the release workflow shows only after the first run on GitHub.

## Learned

- Looking at pictures of the application finds what tests do not. A space before each description was visible for a long time, see 030.
