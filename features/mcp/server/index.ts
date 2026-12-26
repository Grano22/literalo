import { Database } from "bun:sqlite";
import { join } from "node:path";
import {
  createMcpHandler,
  ProtocolError,
  INVALID_PARAMS,
  Server,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  fields,
  item,
  statuses,
  type Author,
  type Item,
  type Kind,
} from "../../../packages/shared";
import { credentials, kinds, type Principal } from "./credentials";

type Workspace = {
  list(owner: string): Promise<Item[]>;
  save(owner: string, key: string, item: Item, by: Author): Promise<string>;
};
const listInput = z.object({
  projectId: z.uuid().optional(),
  parentId: z.uuid().optional(),
  query: z.string().max(200).optional(),
  status: z.enum(statuses).optional(),
  filters: z.record(z.string(), z.string().max(200)).optional(),
  sort: z
    .enum(["newest", "oldest", "title", "status", "revision"])
    .default("newest"),
  limit: z.number().int().min(1).max(50).default(20),
  cursor: z.string().optional(),
});
const remember =
  "Note the account ID where you will find it again: in this conversation, in your memory if you have one, or in the agent file of the project (AGENTS.md, CLAUDE.md or similar) if the user agrees. It is not a secret.";
function offset(cursor?: string) {
  if (cursor === undefined) return 0;
  if (!/^p:[0-9]{1,9}$/.test(cursor))
    throw new ProtocolError(INVALID_PARAMS, "Invalid cursor");
  return Number(cursor.slice(2));
}
function page<T>(items: T[], start: number, limit: number) {
  return {
    items: items.slice(start, start + limit),
    nextCursor:
      start + limit < items.length ? "p:" + (start + limit) : undefined,
  };
}
function projectOf(row: Item, items: Map<string, Item>) {
  if (row.kind === "Project") return row.id;
  if (row.kind === "Comment") return items.get(row.parent!)?.parent;
  return row.parent;
}
function allowed(principal: Principal, row: Item, items: Map<string, Item>) {
  const id = projectOf(row, items);
  return (
    !!id && (principal.projects === "*" || principal.projects.includes(id))
  );
}
function overview({ assets, file, ...row }: Item) {
  return {
    ...row,
    attachments: [
      ...(file ? [file.name] : []),
      ...Object.values(assets ?? {}).flatMap((files) =>
        files.map((x) => x.name),
      ),
    ],
  };
}
type Replicate = (
  db: Database,
  collections: {
    table: string;
    key: string;
    columns: string[];
    watch: string[];
  }[],
) => void;
export function workspaceMcp(
  directory: string,
  workspace: Workspace,
  replicate?: Replicate,
) {
  const db = new Database(join(directory, "service-accounts.sqlite"));
  db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000");
  const keys = credentials(db);
  replicate?.(db, [
    {
      table: "service_accounts",
      key: "id",
      columns: [
        "id",
        "owner",
        "digest",
        "grant",
        "expires",
        "source",
        "former",
        "alias",
      ],
      watch: ["digest", "grant", "expires", "alias"],
    },
    {
      table: "registration_tokens",
      key: "id",
      columns: ["id", "owner", "digest", "grant", "expires", "capacity"],
      watch: [],
    },
  ]);
  const projects = (owner: string) => async () =>
    (await workspace.list(owner))
      .filter((row) => row.kind === "Project")
      .map(({ id, title }) => ({ id, title }));
  type User = Author & { actor?: Author };
  /** The tools an account may use. Saved records name their author. */
  function toolset(principal: Principal, { id, name }: Author) {
    const by = { id, name };
    const catalog: import("@modelcontextprotocol/server").Tool[] = [];
    const calls = new Map<
      string,
      (
        args: unknown,
      ) => Promise<import("@modelcontextprotocol/server").CallToolResult>
    >();
    function tool<S extends z.ZodObject>(
      name: string,
      description: string,
      inputSchema: S,
      read: boolean,
      run: (input: z.output<S>) => Promise<Record<string, unknown>>,
    ) {
      const annotations = {
        readOnlyHint: read,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      };
      catalog.push({
        name,
        description,
        inputSchema: JSON.parse(
          JSON.stringify(z.toJSONSchema(inputSchema, { io: "input" })),
        ),
        annotations,
      });
      calls.set(name, async (args) => {
        const parsed = inputSchema.safeParse(args);
        if (!parsed.success)
          throw new ProtocolError(INVALID_PARAMS, "Invalid tool arguments");
        const output = await run(parsed.data);
        return {
          structuredContent: JSON.parse(JSON.stringify(output)),
          content: [{ type: "text", text: JSON.stringify(output) }],
        };
      });
    }
    const readRows = async () => {
      const rows = await workspace.list(principal.owner);
      return { rows, byId: new Map(rows.map((row) => [row.id, row])) };
    };
    // First, because some harnesses only read the first page of tools.
    tool(
      "who_am_i",
      "Get the ID, name and permissions of your account. " + remember,
      z.object({}),
      true,
      async () => ({
        account: principal.id,
        name: principal.name,
        permissions: principal.scopes,
        projects: principal.projects,
      }),
    );
    const { key } = principal;
    if (key)
      tool(
        "resume_account",
        "Continue as the account you used before, when you noted another account ID than who_am_i returns. It cannot add permissions.",
        z.object({ account: z.uuid() }),
        false,
        async ({ account }) => ({
          result: keys.resume(key, account) ? "resumed" : "refused",
        }),
      );
    for (const kind of kinds) {
      const name = kind.toLowerCase();
      if (principal.scopes.includes(kind + ":read")) {
        tool(
          "list_" + name + "s",
          "List " + name + " records with filters, sorting and pagination.",
          listInput,
          true,
          async (input) => {
            const { rows, byId } = await readRows();
            const query = input.query?.trim().toLowerCase();
            const matches = rows.filter(
              (row) =>
                row.kind === kind &&
                allowed(principal, row, byId) &&
                (!input.projectId ||
                  projectOf(row, byId) === input.projectId) &&
                (!input.parentId || row.parent === input.parentId) &&
                (!input.status || row.data.Status === input.status) &&
                (!query ||
                  [row.title, ...Object.values(row.data)].some((value) =>
                    value.toLowerCase().includes(query),
                  )) &&
                Object.entries(input.filters ?? {}).every(([key, value]) =>
                  row.data[key]?.toLowerCase().includes(value.toLowerCase()),
                ),
            );
            if (input.sort === "oldest") matches.reverse();
            if (input.sort === "title")
              matches.sort(
                (a, b) =>
                  a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
              );
            if (input.sort === "status")
              matches.sort(
                (a, b) =>
                  (a.data.Status ?? "").localeCompare(b.data.Status ?? "") ||
                  a.id.localeCompare(b.id),
              );
            if (input.sort === "revision")
              matches.sort(
                (a, b) => b.revision - a.revision || a.id.localeCompare(b.id),
              );
            return page(
              matches.map(overview),
              offset(input.cursor),
              input.limit,
            );
          },
        );
        tool(
          "get_" + name,
          "Get a " +
            name +
            " by ID. Include file contents only when requested.",
          z.object({
            id: z.uuid(),
            includeFiles: z.boolean().default(false),
          }),
          true,
          async (input) => {
            const { byId } = await readRows();
            const row = byId.get(input.id);
            return {
              item:
                row?.kind === kind && allowed(principal, row, byId)
                  ? input.includeFiles
                    ? row
                    : overview(row)
                  : null,
            };
          },
        );
      }
      if (principal.scopes.includes(kind + ":write")) {
        tool(
          "save_" + name,
          "Create or update a " +
            name +
            ". Supply stable UUIDs for id and requestKey. Use revision 0 for creation and the current revision for updates. Fields: " +
            fields[kind].join(", "),
          z.object({ requestKey: z.uuid(), record: item }),
          false,
          async ({ requestKey, record }) => {
            const { byId } = await readRows();
            const previous = byId.get(record.id);
            if (
              record.kind !== kind ||
              !allowed(principal, record, byId) ||
              (previous && !allowed(principal, previous, byId)) ||
              (kind === "Project" && !previous && principal.projects !== "*")
            )
              return { result: "conflict" };
            return {
              id: record.id,
              result: await workspace.save(
                principal.owner,
                requestKey,
                record,
                by,
              ),
            };
          },
        );
      }
    }
    if (principal.scopes.includes("Ticket:write")) {
      tool(
        "create_ticket",
        "Create a ticket in an existing project. Keep id and requestKey stable when retrying.",
        z.object({
          id: z.uuid(),
          requestKey: z.uuid(),
          projectId: z.uuid(),
          title: z.string().trim().min(1).max(2000),
          status: z.enum(statuses).default("Draft"),
          data: z.record(z.string(), z.string()).default({}),
          discussionId: z.uuid().optional(),
        }),
        false,
        async (input) => {
          const { byId } = await readRows();
          const project = byId.get(input.projectId);
          if (project?.kind !== "Project" || !allowed(principal, project, byId))
            return { result: "conflict" };
          const parsed = item.safeParse({
            id: input.id,
            kind: "Ticket",
            parent: input.projectId,
            source: input.discussionId,
            title: input.title,
            data: { ...input.data, Status: input.status },
            revision: 0,
          });
          if (!parsed.success)
            throw new ProtocolError(INVALID_PARAMS, "Invalid ticket fields");
          return {
            id: input.id,
            result: await workspace.save(
              principal.owner,
              input.requestKey,
              parsed.data,
              by,
            ),
          };
        },
      );
    }
    tool(
      "find_tool",
      "Find visible tools by exact name or partial name.",
      z.object({
        name: z.string().trim().min(1).max(100),
        exact: z.boolean().default(true),
        cursor: z.string().optional(),
      }),
      true,
      async ({ name, exact, cursor }) =>
        page(
          catalog.filter((x) =>
            exact ? x.name === name : x.name.includes(name.toLowerCase()),
          ),
          offset(cursor),
          8,
        ),
    );
    return { catalog, calls };
  }
  const invocation = z.union([
    z.object({ account: z.uuid() }),
    z.object({ user: z.string().min(1).max(128) }),
  ]);
  return {
    identify: keys.identify,
    known: keys.known,
    open: () => keys.defaults().enabled,
    manage: (req: Request, user: User, admin: boolean) =>
      keys.manage(req, user.id, admin, projects(user.id)),
    registration: (
      req: Request,
      user: User,
      admin: boolean,
      client: (id: string) => { name: string } | null,
    ) => keys.registration(req, user.id, admin, projects(user.id), client),
    /** Runs a tool with the permissions of an account, without its token. */
    async test(
      req: Request,
      user: User,
      admin: boolean,
      isPerson: (id: string) => boolean,
    ) {
      if (req.method !== "POST") return new Response(null, { status: 405 });
      const body = await req.json().catch(() => null);
      const target = invocation.safeParse(body);
      if (!target.success) return new Response(null, { status: 400 });
      const principal =
        "account" in target.data
          ? keys.get(target.data.account)
          : isPerson(target.data.user)
            ? keys.everything(target.data.user, user.name)
            : undefined;
      if (!principal || (principal.owner !== user.id && !admin))
        return new Response(null, { status: 404 });
      // The person who tests is the author, not the account.
      const { catalog, calls } = toolset(principal, user.actor ?? user);
      if (body.tool === undefined) return Response.json({ tools: catalog });
      const run = calls.get(String(body.tool));
      if (!run) return new Response(null, { status: 404 });
      try {
        return Response.json(await run(body.arguments ?? {}));
      } catch (error) {
        return Response.json({
          isError: true,
          content: [
            {
              type: "text",
              text:
                error instanceof ProtocolError
                  ? error.message
                  : "The request could not be completed.",
            },
          ],
        });
      }
    },
    fetch(req: Request, principal: Principal) {
      const handler = createMcpHandler(() => {
        const server = new Server(
          { name: "literalo", version: "1.0.0" },
          {
            capabilities: { tools: {} },
            instructions: `You use Literalo as "${principal.name}", account ID ${principal.id}. ${remember} If you noted another Literalo account ID before, call resume_account with it first, so your work stays under one author.`,
          },
        );
        const { catalog, calls } = toolset(principal, principal);
        server.setRequestHandler("tools/call", async ({ params }) => {
          const run = calls.get(params.name);
          if (!run)
            throw new ProtocolError(
              INVALID_PARAMS,
              "Unknown or unavailable tool",
            );
          try {
            return await run(params.arguments ?? {});
          } catch (error) {
            if (error instanceof ProtocolError) throw error;
            return {
              isError: true,
              content: [
                { type: "text", text: "The request could not be completed." },
              ],
            };
          }
        });
        server.setRequestHandler("tools/list", async ({ params }) => {
          const result = page(catalog, offset(params?.cursor), 8);
          return {
            tools: result.items,
            nextCursor: result.nextCursor,
            ttlMs: 0,
            cacheScope: "private",
          };
        });
        return server;
      });
      return handler.fetch(req);
    },
  };
}
