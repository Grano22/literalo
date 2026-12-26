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

const random = () => randomBytes(32).toString("base64url");
const env = process.env;
export async function accounts(directory: string, origin: string) {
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
  const { secret, adminEmail } = db
    .query<{ secret: string; adminEmail: string }, []>(
      "SELECT * FROM installation",
    )
    .get()!;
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
  const admin =
    (await ctx.internalAdapter.findUserByEmail(adminEmail))?.user ??
    (await ctx.internalAdapter.createUser(
      { name: "Administrator", email: adminEmail, emailVerified: true },
      { method: "admin" },
    ));
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS one_password ON account(userId) WHERE providerId='credential'",
  );
  const initialized = () =>
    !!db
      .query("SELECT 1 FROM account WHERE providerId='credential' AND userId=?")
      .get(admin.id);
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
  return {
    handle,
    session,
    adminId: admin.id,
    launch: setup ? origin + "/#setup=" + setup : origin + "/",
    findVerifiedUsers,
    searchVerifiedUsers,
    isVerifiedUser,
  };
}
