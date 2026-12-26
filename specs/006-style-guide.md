# 006 Project style guide

Status — Implemented

## Request

Make Style guide a repeatable Angular Signal Forms subform. Each entry's selector controls which inputs appear.

## Acceptance criteria

- [x] Add and remove entries. Each color role shows a picker and editable hex value. Multiple brand colors can coexist.
- [x] Text font shows separate required name and source inputs. Validation follows the selected type.
- [x] Save, reopen, edit and display the palette and fonts in the project portfolio. Preserve existing free-text notes.

## Decisions and verification

Allow one primary and one secondary color. Brand colors and fonts may repeat. Keep font sources as text and never fetch remote fonts. Use six-digit hex for new colors. Test conditional fields, persistence, invalid values and mobile layout in Chrome.

Passed npm test and task test:binary with Angular 22.3.4. Chrome checked both directions of picker synchronization, validation, multiple brand entries, removal, font details, narrow layout and reopening after restart.
