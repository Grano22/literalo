# 005 Editor controls and project assets

Status — Implemented

## Request

Align the create icon, add field examples and colorful custom select menus, turn tags into editable chips and support project asset uploads.

## Acceptance criteria

- [x] Create buttons have a centered vector plus. Text fields show useful examples. Choice menus show colored icons and remain keyboard accessible.
- [x] Enter, comma or blur adds tags. Chips can be removed and saved tags remain searchable.
- [x] Logo and Brand book accept one file with Replace. Pictures supports multiple files. Every asset field supports dropping and browsing, lists saved files and allows removal.
- [x] Invalid uploads leave previous files intact. Saved assets survive restart and are downloadable.

## Decisions and verification

Keep existing tag strings and legacy asset text readable. Use the existing 512 KiB per-file limit, up to eight pictures, image formats for Logo and Pictures, and PDF or images for Brand book. Test with Chrome and the standalone build.

Passed npm test and task test:binary in Chrome. Verified keyboard selection, tag entry and removal, file replacement, oversized file rejection, multi-file drop, removal, persistence and download. Custom select pickers use CSS base-select where supported and fall back to platform controls.
