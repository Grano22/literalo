import { workspaceMcp } from "./features/mcp/server";
import { syncSettings, workspace } from "./features/workspace/server";
import { accounts } from "./features/accounts/server";
import { join } from "node:path";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";

const directory = process.env.LITERALO_HOME || join(homedir(), ".literalo");
mkdirSync(directory, { recursive: true, mode: 0o700 });
const host = "localhost:" + (process.env.PORT || 4310);
const origin = "http://" + host;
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
  if (path === "/mcp") return mcp.fetch(req);
  if (path === "/sync-settings") {
    const user = await identity.session(req);
    return user
      ? workspaces.syncSettings(req, user.id)
      : new Response(null, { status: 401 });
  }
  if (path === "/service-accounts") {
    const user = await identity.session(req);
    if (!user) return new Response(null, { status: 401 });
    return mcp.manage(req, user.id);
  }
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
  if (attachment && req.method === "GET") {
    const user = await identity.session(req);
    return user
      ? workspaces.attachment(user.id, attachment[1], attachment[2])
      : new Response(null, { status: 401 });
  }
  if (path.startsWith("/rpc") || path === "/events") {
    const user = await identity.session(req);
    if (!user) return new Response(null, { status: 401 });
    const owner = user.id;
    if (path === "/events") {
      let close: () => void;
      return new Response(
        new ReadableStream({
          start(controller) {
            const push = () => controller.enqueue("data: refresh\n\n");
            const timer = setInterval(async () => {
              if (!live) return;
              const active = await identity.session(req).catch(() => null);
              if (!live) return;
              if (active?.id !== owner) {
                close();
                controller.close();
              } else controller.enqueue(": ping\n\n");
            }, 15000);
            let live = true;
            events.addEventListener(owner, push);
            close = () => {
              live = false;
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
  const name = path === "/" ? "index.html" : path.slice(1);
  if (/^[\w.-]+\.(js|css|html|txt|md)$/.test(name)) {
    const file = Bun.file(join(browserDir, name));
    if (await file.exists())
      return new Response(file, { status: name === "410.html" ? 410 : 200 });
  }
  return new Response(null, { status: 404 });
}
Bun.serve({
  hostname: "127.0.0.1",
  port: Number(host.split(":")[1]),
  idleTimeout: 60,
  maxRequestBodySize: 10 * 1024 * 1024,
  async fetch(req) {
    const res = await serve(req);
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
