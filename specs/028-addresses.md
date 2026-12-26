# 028 Breadcrumbs and addresses

Status — Implemented

## Request

Breadcrumbs on all pages, always starting with Projects, followed by the product name and the place inside it. The router is updated as well.

## Who and why

People who jump between projects, share a link to a ticket with an agent or reload the page. Before, every page had the same address, and going back left the application.

## Acceptance criteria

- [x] Every page of the workspace shows where it is: Projects, the project, the section and the record. Each level leads there, and the last one is the current page.
- [x] Every page has its own address. Back, forward, reload, bookmarks and opening a level in a new tab work.
- [x] After signing in, the person returns to the address they asked for.
- [x] An address of something that does not exist leads to the projects with a message.
- [x] Moving to a page puts the focus on its heading and updates the window title.

## Decisions and open questions

- "foroter" in the request was read as router. The application has no footer.
- The addresses use IDs, so renaming keeps links working. They are stable from now on.
- A small module maps addresses to pages instead of the Angular router, because there is one level of nesting and the code stays independent of the framework.
- The breadcrumbs replace the links back to the list. The account page keeps its own way back.

## Verification

`npm run check`, `tests/route.test.mjs` (every address and refused ones) and the Chrome smoke test: levels, back, forward, reload, a deep link before signing in, and an unknown address.
