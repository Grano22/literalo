import { workspaceMcp } from "./features/mcp/server";
import { syncSettings, workspace } from "./features/workspace/server";
import { accounts } from "./features/accounts/server";
import { guarded, offerRecovery } from "./features/recovery/server";
import { maxBody, preferSurvival, traffic } from "./features/traffic/server";
import { join } from "node:path";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";

const directory = process.env.LITERALO_HOME || join(homedir(), ".literalo");
mkdirSync(directory, { recursive: true, mode: 0o700 });
const host = "localhost:" + (process.env.PORT || 4310);
const origin = "http://" + host;
preferSurvival();
const recovery = offerRecovery(directory);
const settings = syncSettings(directory);
const identity = await accounts(directory, origin, settings.active.global);
const workspaces = await workspace(
  directory,
  identity.adminId,
  identity.isVerifiedUser,
  settings,
  identity.formerAdmins,
  identity.sharesAccounts,
);
const { handler, events } = workspaces;
const mcp = workspaceMcp(directory, workspaces, identity.replicate);
recovery?.merge(
  identity.adminId,
  (read) => identity.restore(read) + workspaces.restore(read),
);
await workspaces.start();
const gate = traffic(() => {
  console.error("Memory is exhausted. Stopping to protect the data.");
  // Without a goodbye the recovery helper treats this as a crash.
  process.exit(70);
});
const browserDir = Bun.embeddedFiles.length
  ? join(import.meta.dir, "browser")
  : join(import.meta.dir, "dist/browser");
async function serve(req: Request) {
  const path = new URL(req.url).pathname;
  const navigation =
    req.method === "GET" &&
    (path === "/" ||
      path === "/api/auth/callback/google" ||
      path === "/api/auth/callback/sso");
  if (
    req.headers.get("host") !== host ||
    (!navigation &&
      (![null, "same-origin", "none"].includes(
        req.headers.get("sec-fetch-site"),
      ) ||
        (req.method !== "GET" &&
          req.headers.get("origin") !== origin &&
          !(path === "/mcp" && !req.headers.has("origin"))) ||
        ![null, origin].includes(req.headers.get("origin"))))
  )
    return new Response(null, { status: 403 });
  if (path === "/mcp") {
    const owner = mcp.owner(req);
    return gate.perClient(owner && "mcp:" + owner, () => mcp.fetch(req));
  }
  const name = path === "/" ? "index.html" : path.slice(1);
  if (/^[\w.-]+\.(js|css|html|txt|md)$/.test(name)) {
    const file = Bun.file(join(browserDir, name));
    if (await file.exists())
      return new Response(file, { status: name === "410.html" ? 410 : 200 });
  }
  const user = await identity.session(req);
  return gate.perClient(user?.id, () => route(req, path, user?.id));
}
async function route(req: Request, path: string, owner?: string) {
  if (path === "/sync-settings")
    return owner
      ? workspaces.syncSettings(req, owner)
      : new Response(null, { status: 401 });
  if (path === "/service-accounts")
    return owner ? mcp.manage(req, owner) : new Response(null, { status: 401 });
  if (
    path.startsWith("/api/auth/") ||
    path === "/account" ||
    path === "/account/setup" ||
    path === "/account/avatar" ||
    path === "/account-sync" ||
    path === "/email-settings" ||
    path === "/accounts/search"
  ) {
    // The avatar handler applies its own limit.
    if (
      path !== "/account/avatar" &&
      Number(req.headers.get("content-length")) > 65536
    )
      return new Response(null, { status: 413 });
    return identity.handle(req, path);
  }
  const attachment = /^\/attachments\/([a-f0-9-]{36})\/([a-f0-9]{64})$/.exec(
    path,
  );
  if (attachment && req.method === "GET")
    return owner
      ? workspaces.attachment(owner, attachment[1], attachment[2])
      : new Response(null, { status: 401 });
  if (path.startsWith("/rpc") || path === "/events") {
    if (!owner) return new Response(null, { status: 401 });
    if (path === "/events") {
      const release = gate.stream(owner);
      if (!release) return gate.refuse(429, 5);
      let close: () => void;
      return new Response(
        new ReadableStream({
          start(controller) {
            let queued: ReturnType<typeof setTimeout> | undefined;
            // Many changes become one refresh, and a slow reader gets no more.
            const push = () => {
              queued ??= setTimeout(() => {
                queued = undefined;
                if (live && (controller.desiredSize ?? 0) > 0)
                  controller.enqueue("data: refresh\n\n");
              }, 100);
            };
            const timer = setInterval(async () => {
              if (!live) return;
              const active = await identity.session(req).catch(() => null);
              if (!live) return;
              if (active?.id !== owner) {
                close();
                controller.close();
              } else if ((controller.desiredSize ?? 0) > 0)
                controller.enqueue(": ping\n\n");
            }, 15000);
            let live = true;
            events.addEventListener(owner, push);
            close = () => {
              live = false;
              release();
              clearTimeout(queued);
              clearInterval(timer);
              events.removeEventListener(owner, push);
            };
            push();
          },
          cancel() {
            close();
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }
    if (req.method !== "POST" || req.headers.get("origin") !== origin)
      return new Response(null, { status: 403 });
    return (
      (await handler.handle(req, { prefix: "/rpc", context: { owner } }))
        .response ?? new Response(null, { status: 404 })
    );
  }
  return new Response(null, { status: 404 });
}
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(host.split(":")[1]),
  idleTimeout: 60,
  maxRequestBodySize: maxBody,
  development: false,
  async fetch(req) {
    const res = await gate
      .admit(req, () => serve(req))
      .catch((error) => {
        console.error(error);
        return new Response(null, { status: 500 });
      });
    for (const [k, v] of Object.entries({
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), unload=()",
    }))
      res.headers.set(k, v);
    return res;
  },
});
// Launchers read the first line as the address to open.
console.log(identity.launch);
console.log("MCP server: " + origin + "/mcp");

const helper = guarded(() => {
  const accounts = identity.snapshot();
  return {
    directory,
    admin: identity.adminId,
    sources: [
      ...(accounts ??
        ["accounts.sqlite", "service-accounts.sqlite"].map((file) => ({
          file,
          full: true,
        }))),
      workspaces.snapshot(!!accounts),
    ],
  };
});
const unsynced = () => identity.unsynced() + workspaces.unsynced();
let stopping = false;
async function stop() {
  // A second signal does not wait.
  if (stopping) {
    helper.stop(unsynced() > 0);
    process.exit(1);
  }
  stopping = true;
  const deadline = Bun.sleep(3000);
  await Promise.race([server.stop(), Bun.sleep(1000)]);
  void server.stop(true);
  for (let before = Infinity; unsynced() && unsynced() < before;) {
    before = unsynced();
    const late = await Promise.race([
      Promise.all([identity.flush(), workspaces.flush()]).then(() => false),
      deadline.then(() => true),
    ]);
    if (late) break;
  }
  helper.stop(unsynced() > 0);
  process.exit(0);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.on(signal, () => void stop());
