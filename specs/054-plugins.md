# 054 Plugins

Status — Implemented

## Request

"make it as a plugin spec drive mutators, enabled by default and bundled, make plugin system btw"

## Who and why

People who run Literalo want features that not everybody needs, without a heavier core, and want to add their own. The first plugin is [055 Spec sync](055-spec-sync.md).

Out of scope: a catalog, downloads, updates, and pages in the browser that come from plugins of others.

## Acceptance criteria

- [x] Given a new installation, bundled plugins that ask for it are on without any step.
- [x] Given the settings, the administrator sees a Plugins tab with name, description, version and origin of each plugin, and turns one on or off. It takes effect without a restart and stays after one.
- [x] Members do not see the tab, and the server refuses their changes.
- [x] Given a plugin that is on, agents see its MCP tools if their account has the permissions that the tool names. Turned off, its tools and addresses are gone.
- [x] A plugin cannot replace a tool of Literalo or of another plugin.
- [x] Given a folder in `~/.literalo/plugins`, it is listed, but its code is not loaded before the administrator turns it on. This works with the executable too.
- [x] A plugin that fails to start is shown as failed. Literalo and the other plugins keep working.

## Decisions and open questions

- One interface for bundled and own plugins, in `packages/shared/plugin.ts`. A plugin gets what it needs from the host and imports nothing from Literalo.
- Plugins run inside the server with all its rights. There is no sandbox, so only the administrator turns one on, and the page says what that means.
- Writing files outside of Literalo is a permission of its own for agents, `Files:write`. Accounts that exist do not get it.
- The parts of bundled plugins in the browser are built with the app, because the content security policy allows no other scripts.

## Verification

- `node tests/plugins.mjs`, also with the executable: listing without loading, turning on and off, permissions of members and agents, names that are taken, a plugin that fails, settings after a restart.
- `node smoke.mjs`: the tab in the settings.

## Learned

- A compiled executable of Bun can import JavaScript from outside, so own plugins need no build of Literalo.
