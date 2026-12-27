import { workspaceMcp } from "./features/mcp/server";
import { syncSettings, workspace } from "./features/workspace/server";
import { assets } from "./features/assets/server";
import { accounts } from "./features/accounts/server";
import { guarded, offerRecovery } from "./features/recovery/server";
import { plugins } from "./features/plugins/server";
import { specSync } from "./features/specs/server";
import { maxBody, preferSurvival, traffic } from "./features/traffic/server";
import { appPath } from "./packages/shared";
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
const extensions = plugins(directory, [specSync], workspaces, identity.adminId);
const mcp = workspaceMcp(directory, workspaces, identity.replicate, extensions);
recovery?.merge(
  identity.adminId,
  (read) => identity.restore(read) + workspaces.restore(read),
);
await workspaces.start();
await extensions.start();
const fetchAsset = assets();
const gate = traffic(() => {
  console.error("Memory is exhausted. Stopping to protect the data.");
  // Without a goodbye the recovery helper treats this as a crash.
  process.exit(70);
});
const browserDir = Bun.embeddedFiles.length
  ? join(import.meta.dir, "browser")
  : join(import.meta.dir, "dist/browser");
// The page lists the checksums of parts that are loaded later. This allows
// that list and no other script in the page.
const lazyParts = [
  ...(await Bun.file(join(browserDir, "index.html")).text()).matchAll(
    /<script type="importmap"[^>]*>([^]*?)<\/script>/g,
  ),
]
  .map(([, list]) => {
    const sum = new Bun.CryptoHasher("sha256").update(list).digest("base64");
    return ` 'sha256-${sum}'`;
  })
  .join("");
const authorize = "/api/auth/oauth2/authorize";
const agentPages = ["/agent-sign-in", "/agent-approve", "/agent-closed"];
// Harnesses call these without a browser, so they send no Origin.
const harnessPaths = [
  "/mcp",
  "/api/auth/oauth2/token",
  "/api/auth/oauth2/register",
  "/api/auth/oauth2/revoke",
];
async function serve(req: Request) {
  const path = new URL(req.url).pathname;
  const navigation =
    req.method === "GET" &&
    (path === "/" ||
      appPath.test(path) ||
      agentPages.includes(path) ||
      path === authorize ||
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
          !(harnessPaths.includes(path) && !req.headers.has("origin"))) ||
        ![null, origin].includes(req.headers.get("origin"))))
  )
    return new Response(null, { status: 403 });
  if (path === "/mcp") {
    const found = await mcp.identify(req, async () => {
      const signed = await identity.agent(req);
      // Otherwise a revoked agent renews its sign-in instead of asking again.
      if (
        !(signed instanceof Response) &&
        !mcp.known(signed.client, signed.user)
      )
        identity.endSignIn(signed.client, signed.user);
      return signed;
    });
    if (!found || found instanceof Response)
      return gate.perClient(
        undefined,
        async () => found ?? ((await identity.agent(req, false)) as Response),
      );
    return gate.perClient("mcp:" + found.id, () => mcp.fetch(req, found));
  }
  const name =
    path === "/" || appPath.test(path) || agentPages.includes(path)
      ? "index.html"
      : path.slice(1);
  if (
    /^(library\/([\w-]+\/){0,2})?[\w.-]+\.(js|css|html|txt|md|json|woff2|wasm|bcmap|ttf|pfb|icc)$/.test(
      name,
    )
  ) {
    const file = Bun.file(join(browserDir, name));
    if (await file.exists())
      return new Response(file, { status: name === "410.html" ? 410 : 200 });
  }
  const user = await identity.session(req);
  return gate.perClient(user?.id, () => route(req, path, user));
}
type User = NonNullable<Awaited<ReturnType<typeof identity.session>>>;
async function route(req: Request, path: string, user: User | null) {
  const owner = user?.id;
  const admin = owner === identity.adminId;
  if (path === authorize && user) {
    const client = new URL(req.url).searchParams.get("client_id") ?? "";
    if (!mcp.known(client, user.id)) {
      if (!mcp.open()) return Response.redirect(origin + "/agent-closed", 303);
      identity.endSignIn(client, user.id);
    }
  }
  if (path === "/api/auth/oauth2/register" && !mcp.open())
    return new Response(null, { status: 403 });
  if (path === "/sync-settings")
    return owner
      ? workspaces.syncSettings(req, owner)
      : new Response(null, { status: 401 });
  if (["/service-accounts", "/self-registration", "/mcp-test"].includes(path)) {
    if (!user) return new Response(null, { status: 401 });
    if (path === "/mcp-test") return mcp.test(req, user, admin);
    // Credentials outlive the visit, so only the person creates them.
    if (user.actor && req.method !== "GET")
      return new Response(null, { status: 403 });
    return path === "/service-accounts"
      ? mcp.manage(req, user, admin)
      : mcp.registration(req, user, admin, identity.client);
  }
  if (
    path.startsWith("/api/auth/") ||
    path.startsWith("/.well-known/oauth-") ||
    path === "/people" ||
    path === "/impersonate" ||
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
  if (path === "/plugins" || path.startsWith("/plugins/"))
    return user
      ? extensions.handle(req, path, user.id, user.actor ?? user)
      : new Response(null, { status: 401 });
  if (path === "/assets/fetch")
    return owner ? fetchAsset(req, owner) : new Response(null, { status: 401 });
  const part = /^\/files\/([a-f0-9]{64})\/(\d{1,3})$/.exec(path);
  if (part)
    return owner
      ? workspaces.upload(req, owner, part[1], Number(part[2]))
      : new Response(null, { status: 401 });
  const attachment = /^\/attachments\/([a-f0-9-]{36})\/([a-f0-9]{64})$/.exec(
    path,
  );
  if (attachment && req.method === "GET")
    return owner
      ? workspaces.attachment(owner, attachment[1], attachment[2])
      : new Response(null, { status: 401 });
  if (path.startsWith("/rpc") || path === "/events") {
    if (!user || !owner) return new Response(null, { status: 401 });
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
      (
        await handler.handle(req, {
          prefix: "/rpc",
          context: {
            owner,
            by: user.actor ?? { id: owner, name: user.name },
          },
        })
      ).response ?? new Response(null, { status: 404 })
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
        // Blobs are pictures inside of 3D files. Decoders are WebAssembly.
        `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'${lazyParts}; worker-src 'self'; style-src 'self'; connect-src 'self' blob:; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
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
