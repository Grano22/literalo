import { mailSettings } from "./mail-settings";
import { Database } from "bun:sqlite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { passkey } from "@better-auth/passkey";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { mailOutbox } from "./mail";
import { avatars } from "./avatar";
import {
  accountSync,
  WrongKey,
  type AccountTarget,
  type ReadRows,
} from "./sync";

const random = () => randomBytes(32).toString("base64url");
const env = process.env;
export async function accounts(
  directory: string,
  origin: string,
  target?: AccountTarget,
) {
  const db = new Database(join(directory, "accounts.sqlite"));
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS installation(id INTEGER PRIMARY KEY CHECK(id=1),secret TEXT NOT NULL,adminEmail TEXT NOT NULL)",
  );
  const initial = z
    .email()
    .parse(env.LITERALO_ADMIN_EMAIL || "admin@literalo.invalid")
    .toLowerCase();
  db.query("INSERT OR IGNORE INTO installation VALUES(1,?,?)").run(
    random(),
    initial,
  );
  const installation = () =>
    db
      .query<{ secret: string; adminEmail: string }, []>(
        "SELECT * FROM installation",
      )
      .get()!;
  const { secret } = installation();
  const google = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  const sso = !!(
    env.OIDC_DISCOVERY_URL &&
    env.OIDC_CLIENT_ID &&
    env.OIDC_CLIENT_SECRET
  );
  if (sso && new URL(env.OIDC_DISCOVERY_URL!).protocol !== "https:")
    throw Error("OIDC discovery requires HTTPS");
  const delivery = mailSettings(db);
  const registration = delivery.active.mode !== "off";
  const auth = betterAuth({
    appName: "Literalo",
    baseURL: origin,
    secret,
    database: db,
    trustedOrigins: [origin],
    advanced: {
      cookiePrefix: "literalo" + new URL(origin).port,
      ipAddress: { ipAddressHeaders: ["x-literalo-ip"] },
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
    },
    rateLimit: { enabled: true, storage: "database", window: 60, max: 100 },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 12 },
    verification: { storeIdentifier: "hashed" },
    account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
    emailAndPassword: {
      enabled: true,
      disableSignUp: !registration,
      requireEmailVerification: true,
      minPasswordLength: 15,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 1800,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        mail.enqueue(
          "reset",
          user,
          origin + "/#reset=" + encodeURIComponent(token),
        );
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      expiresIn: 3600,
      sendVerificationEmail: async ({ user, token }) => {
        mail.enqueue(
          "verify",
          user,
          origin + "/#verify=" + encodeURIComponent(token),
        );
      },
    },
    socialProviders: google
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID!,
            clientSecret: env.GOOGLE_CLIENT_SECRET!,
          },
        }
      : {},
    plugins: [
      passkey({
        rpName: "Literalo",
        rpID: "localhost",
        origin,
        authenticatorSelection: {
          userVerification: "required",
          residentKey: "required",
        },
      }),
      ...(sso
        ? [
            genericOAuth({
              config: [
                {
                  providerId: "sso",
                  clientId: env.OIDC_CLIENT_ID!,
                  clientSecret: env.OIDC_CLIENT_SECRET!,
                  discoveryUrl: env.OIDC_DISCOVERY_URL!,
                  requireIdTokenVerification: true,
                  pkce: true,
                  scopes: ["openid", "profile", "email"],
                },
              ],
            }),
          ]
        : []),
    ],
  });
  const migrations = await getMigrations(auth.options);
  await migrations.runMigrations();
  const mail = mailOutbox(db, delivery.active);
  const ctx = await auth.$context;
  const avatar = avatars(db);
  const hasPassword = (id: string) =>
    !!db
      .query("SELECT 1 FROM account WHERE providerId='credential' AND userId=?")
      .get(id);
  // Records of an unused placeholder follow the administrator that replaced it.
  db.exec("CREATE TABLE IF NOT EXISTS former_admins(id TEXT PRIMARY KEY)");
  const { accountsKey } = target ?? {};
  const sync =
    target && accountsKey
      ? accountSync({ ...target, accountsKey }, async () => {
          if (!initialized()) return false;
          const holder = await sync!.claimAdmin({
            userId: admin.id,
            email: adminEmail,
          });
          if (holder.userId === admin.id) return true;
          sync!.refuse();
          return false;
        })
      : undefined;
  if (sync) {
    let mark = 0;
    const verified = (column: string) =>
      `EXISTS(SELECT 1 FROM user u WHERE u.id=x."${column}" AND u.emailVerified=1)`;
    sync.replicate(
      db,
      [
        {
          table: "user",
          key: "id",
          columns: [
            "id",
            "name",
            "email",
            "emailVerified",
            "createdAt",
            "updatedAt",
          ],
          watch: ["name", "email", "emailVerified"],
          ready: verified("id"),
        },
        {
          // OAuth tokens are encrypted for this installation and stay here.
          table: "account",
          key: "id",
          columns: [
            "id",
            "accountId",
            "providerId",
            "userId",
            "scope",
            "password",
            "createdAt",
            "updatedAt",
          ],
          watch: ["password"],
          ready: verified("userId"),
        },
        {
          table: "passkey",
          key: "id",
          columns: [
            "id",
            "name",
            "publicKey",
            "userId",
            "credentialID",
            "counter",
            "deviceType",
            "backedUp",
            "transports",
            "createdAt",
            "aaguid",
          ],
          watch: ["name", "counter"],
          ready: verified("userId"),
        },
        {
          table: "avatar",
          key: "userId",
          columns: ["userId", "type", "content", "version"],
          watch: ["version"],
          ready: verified("userId"),
        },
      ],
      {
        // The installation where a change was made already sent its email.
        before() {
          mark =
            db
              .query<{ last: number | null }, []>(
                "SELECT max(rowid) AS last FROM email_outbox",
              )
              .get()?.last ?? 0;
        },
        after() {
          db.query("DELETE FROM email_outbox WHERE rowid>?").run(mark);
        },
        row(table, row) {
          if (table !== "account" || !row) return;
          const old = db
            .query<{ password: string | null }, [string]>(
              "SELECT password FROM account WHERE id=?",
            )
            .get(String(row.id));
          if (old && old.password !== row.password)
            db.query("DELETE FROM session WHERE userId=?").run(
              String(row.userId),
            );
        },
      },
    );
    const local = db
      .query<{ id: string }, [string]>("SELECT id FROM user WHERE email=?")
      .get(installation().adminEmail);
    if (!local || !hasPassword(local.id)) {
      try {
        const external = await sync.claimed();
        if (external) {
          db.transaction(() => {
            if (local && local.id !== external.userId) {
              db.query("INSERT OR IGNORE INTO former_admins VALUES(?)").run(
                local.id,
              );
              db.query("DELETE FROM user WHERE id=?").run(local.id);
            }
            db.query("UPDATE installation SET adminEmail=?").run(
              external.email,
            );
          }).immediate();
          await sync.bootstrap();
          if (!hasPassword(external.userId))
            throw Error("The external administrator is incomplete");
          console.log("Using the administrator from the external database");
        }
      } catch (error) {
        throw Error(
          error instanceof WrongKey
            ? "The accountsKey does not match the accounts in the external database."
            : "Could not fetch accounts from the external database. Check that it is running, or remove accountsKey to set up a separate administrator.",
          { cause: error },
        );
      }
    }
  }
  const { adminEmail } = installation();
  const admin =
    (await ctx.internalAdapter.findUserByEmail(adminEmail))?.user ??
    (await ctx.internalAdapter.createUser(
      { name: "Administrator", email: adminEmail, emailVerified: true },
      { method: "admin" },
    ));
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS one_password ON account(userId) WHERE providerId='credential'",
  );
  const initialized = () => hasPassword(admin.id);
  let setup = initialized() ? null : random();
  async function session(req: Request) {
    const current = await auth.api.getSession({ headers: req.headers });
    return current?.user.emailVerified ? current.user : null;
  }
  const verifiedUserQuery = db.query<
    { id: string; name: string; email: string },
    [string]
  >("SELECT id,name,email FROM user WHERE id=? AND emailVerified=1");
  function findVerifiedUsers(ids: string[]) {
    const found = new Map<
      string,
      { id: string; name: string; email: string }
    >();
    for (const id of ids.slice(0, 20)) {
      if (id.length < 1 || id.length > 128 || found.has(id)) continue;
      const user = verifiedUserQuery.get(id);
      if (user) found.set(id, user);
    }
    return [...found.values()];
  }
  function searchVerifiedUsers(query: string) {
    const value = query.trim();
    if (value.length < 2 || value.length > 100) return [];
    const pattern = "%" + value.replace(/[!%_]/g, "!$&") + "%";
    return db
      .query<{ id: string; name: string; email: string }, [string, string]>(
        "SELECT id,name,email FROM user WHERE emailVerified=1 AND (name LIKE ? ESCAPE '!' COLLATE NOCASE OR email LIKE ? ESCAPE '!' COLLATE NOCASE) ORDER BY name COLLATE NOCASE LIMIT 10",
      )
      .all(pattern, pattern);
  }
  function isVerifiedUser(id: string) {
    return !!verifiedUserQuery.get(id);
  }
  async function handle(req: Request, path: string) {
    if (path === "/email-settings") {
      const user = await session(req);
      if (!user) return new Response(null, { status: 401 });
      return user.id === admin.id
        ? delivery.handle(req)
        : new Response(null, { status: 403 });
    }
    if (path === "/account-sync") {
      const user = await session(req);
      if (!user) return new Response(null, { status: 401 });
      if (user.id !== admin.id) return new Response(null, { status: 403 });
      return Response.json(sync ? sync.status() : null);
    }
    if (path === "/account/avatar") {
      const user = await session(req);
      return user
        ? avatar.handle(req, user.id)
        : new Response(null, { status: 401 });
    }
    if (path === "/accounts/search") {
      if (req.method !== "GET") return new Response(null, { status: 405 });
      if (!(await session(req))) return new Response(null, { status: 401 });
      const params = new URL(req.url).searchParams;
      const query = params.get("q");
      const ids = params.getAll("id");
      if (query !== null && ids.length === 0)
        return Response.json(searchVerifiedUsers(query));
      if (query === null && ids.length > 0 && ids.length <= 20)
        return Response.json(findVerifiedUsers(ids));
      return new Response(null, { status: 400 });
    }
    if (path === "/account" && req.method === "GET") {
      const user = await session(req);
      return Response.json({
        google,
        sso,
        registration,
        setup: !initialized(),
        user: user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              admin: user.id === admin.id,
              avatar: avatar.version(user.id),
            }
          : null,
      });
    }
    if (path === "/account/setup" && req.method === "POST") {
      const body = await req.json().catch(() => null);
      if (!setup || body?.token !== setup || initialized())
        return new Response(null, { status: 403 });
      const result = z
        .string()
        .min(15)
        .max(128)
        .refine((v) => v.trim().length >= 15)
        .safeParse(body.password);
      if (!result.success) return new Response(null, { status: 400 });
      const key = setup;
      setup = null;
      try {
        const password = await ctx.password.hash(result.data);
        if (sync) {
          const holder = await sync
            .claimAdmin({ userId: admin.id, email: adminEmail })
            .catch(() => null);
          if (holder?.userId !== admin.id) {
            setup = key;
            return new Response(null, { status: holder ? 409 : 503 });
          }
        }
        await ctx.internalAdapter.linkAccount({
          providerId: "credential",
          userId: admin.id,
          accountId: admin.id,
          password,
        });
      } catch (error) {
        setup = key;
        throw error;
      }
      return Response.json({ email: adminEmail });
    }
    const endpoint = path.slice("/api/auth/".length);
    const allowed = [
      "sign-in/email",
      "sign-in/social",
      "sign-up/email",
      "sign-out",
      "get-session",
      "verify-email",
      "request-password-reset",
      "reset-password",
      "change-password",
      "callback/google",
      "callback/sso",
      "passkey/generate-register-options",
      "passkey/verify-registration",
      "passkey/generate-authenticate-options",
      "passkey/verify-authentication",
      "passkey/list-user-passkeys",
      "passkey/delete-passkey",
    ];
    if (!path.startsWith("/api/auth/") || !allowed.includes(endpoint))
      return new Response(null, { status: 404 });
    if (!registration && endpoint === "request-password-reset")
      return new Response(null, { status: 403 });
    if (
      endpoint.startsWith("passkey/") &&
      ![
        "passkey/generate-authenticate-options",
        "passkey/verify-authentication",
      ].includes(endpoint) &&
      !(await session(req))
    )
      return new Response(null, { status: 401 });
    const headers = new Headers(req.headers);
    headers.set("x-literalo-ip", "127.0.0.1");
    return auth.handler(new Request(req, { headers }));
  }
  sync?.start();
  return {
    replicate: sync?.replicate,
    sharesAccounts: () => !!sync?.joined(),
    /** Unsynced account changes, or nothing when accounts only exist here. */
    snapshot: () =>
      sync && !sync.refused()
        ? sync
            .snapshot()
            .map((source) =>
              source.file === "accounts.sqlite"
                ? { ...source, tables: { installation: "", mail_settings: "" } }
                : source,
            )
        : undefined,
    restore: (read: ReadRows) => sync?.restore(read) ?? 0,
    flush: () => sync?.cycle(),
    unsynced: () => (sync && !sync.refused() ? sync.waiting() : 0),
    formerAdmins: db
      .query<{ id: string }, []>("SELECT id FROM former_admins")
      .all()
      .map(({ id }) => id),
    handle,
    session,
    adminId: admin.id,
    launch: setup ? origin + "/#setup=" + setup : origin + "/",
    findVerifiedUsers,
    searchVerifiedUsers,
    isVerifiedUser,
  };
}
