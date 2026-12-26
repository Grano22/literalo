# 032 Architecture diagrams

Status — Implemented

## Request

The project portfolio gets sections for the architecture of the product, where HLD, C4 and all other types of diagrams are uploaded, including custom ones.

## Who and why

People and agents who need to understand how a product is built before they change it.

## Acceptance criteria

- [x] The portfolio has an Architecture section. Diagrams are grouped: design, C4 model, behavior, data, infrastructure and other.
- [x] A diagram has a type such as high-level design, C4 container, sequence or entity relationship, or is a custom one with a name of its own.
- [x] Diagrams are uploaded, fetched from a URL, imported from a ZIP file or drawn, like every asset.
- [x] Besides pictures and PDF, sources are accepted: Mermaid, PlantUML, Structurizr, draw.io and Excalidraw. Their text is shown.
- [x] A diagram opens with its details, where the type can be changed.
- [x] Agents list, read and save diagrams with their type.

## Decisions and open questions

- A diagram is an asset with a type, so rights, sync, deletion and permissions are the same.
- Sources are shown as text and not drawn. Drawing Mermaid needs a large library, so decide whether it is worth it.
- Versions of a diagram are not kept. Decide whether architecture needs a history like features.

## Verification

`npm run check`, `tests/unzip.test.mjs` (endings of sources), `tests/agents.mjs` (an unknown type is refused with the allowed ones) and the Chrome smoke test (`architecture-smoke.mjs`: upload of a picture, a Mermaid source and a custom diagram, changing the type, drawing with the chosen type, phone width).

## Learned

A field that reports only when it is left loses its value when a button is clicked right after typing. Forms with a button listen while typing.
