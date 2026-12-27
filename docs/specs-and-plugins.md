# Spec sync and plugins

How specifications in a repository stay in line with Literalo, and how to extend it.

## Spec sync

Changes in Literalo go back into the specs of a repository, piece by piece. On the page of a project, below **Specification files**, the administrator connects the folder of a Git repository. Literalo then lists each change with its difference, and writes only those that you select. It never commits.

| In Literalo                                | In the repository                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| A new feature                              | A new numbered spec from your `_template`, and a row in the index                                 |
| A new ticket                               | An open task in the list of its spec                                                              |
| A ticket is Merged or Released             | Its task is ticked, if a comment begins with `Evidence:`                                          |
| A changed acceptance criterion             | The same criterion in the spec, with its number                                                   |
| A discussion with `Answer:` or `Decision:` | A draft in `docs/adr` if you keep decision records. Otherwise the question moves to the decisions |

If only the file changed, the change is offered to Literalo. If both changed, you choose. Files with uncommitted changes are left alone, except those that Literalo made. `specs/.literalo.json` holds what both sides said when they last agreed, so commit it with the specs.

Agents can do the same with `preview_spec_changes` and `apply_spec_changes`. Their account needs the permission to read and write files in connected project folders.

This is a bundled plugin. Turn it off in **Settings › Plugins**.

## Plugins

The administrator turns plugins on and off in **Settings › Plugins**, without a restart. Bundled plugins come with Literalo. Your own go into `~/.literalo/plugins/<id>`, with two files:

```json
{
  "name": "Record counter",
  "description": "Lets agents count records.",
  "version": "1.0"
}
```

```js
// index.js, next to plugin.json
export default {
  start: (host) => ({
    tools: [
      {
        name: "count_records",
        description: "Count the records of the workspace.",
        input: host.z.object({}),
        read: true,
        needs: ["Project:read"],
        run: async (input, caller) => ({
          count: (await host.list(caller.owner)).length,
        }),
      },
    ],
  }),
};
```

A plugin can add MCP tools, answer addresses below `/plugins/<id>/`, read and save records, and keep settings. The interface is [packages/shared/plugin.ts](../packages/shared/plugin.ts). Plugins run with all rights of Literalo and there is no sandbox, so their code is not loaded before you turn them on. After you change the code, restart Literalo.
