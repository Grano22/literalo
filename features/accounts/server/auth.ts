import { mailSettings } from "./mail-settings";
import { Database } from "bun:sqlite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { passkey } from "@better-auth/passkey";
import { mcp, requireMcpAuth } from "@better-auth/mcp";
import { jwt } from "better-auth/plugins/jwt";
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
  const resource = origin + "/mcp";
  const auth = betterAuth({
    appName: "Literalo",
    baseURL: origin,
    secret,
    database: db,
    trustedOrigins: [origin],
    // Session tokens must not pass as MCP access tokens.
    disabledPaths: ["/token"],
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
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: "/agent-sign-in",
        consentPage: "/agent-approve",
        resource,
        scopes: ["openid", "offline_access"],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
        // Every call also checks the agent, so revoking works at once.
        accessTokenExpiresIn: 60 * 60 * 24 * 30,
        refreshTokenExpiresIn: 60 * 60 * 24 * 90,
      }),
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
  type Person = { id: string; name: string; email: string };
  // In memory, so a restart always returns to the administrator.
  const acting = new Map<string, { user: string; until: number }>();
  /** The effective user. `actor` names the administrator acting as them. */
  async function session(
    req: Request,
  ): Promise<(Person & { actor?: { id: string; name: string } }) | null> {
    const current = await auth.api.getSession({ headers: req.headers });
    if (!current?.user.emailVerified) return null;
    const { id, name, email } = current.user;
    const role = acting.get(current.session.id);
    if (role && id === admin.id) {
      const person =
        role.until > Date.now() && verifiedUserQuery.get(role.user);
      if (person) return { ...person, actor: { id, name } };
      acting.delete(current.session.id);
    }
    return { id, name, email };
  }
  async function impersonate(req: Request) {
    const current = await auth.api.getSession({ headers: req.headers });
    if (!current) return new Response(null, { status: 401 });
    if (current.user.id !== admin.id)
      return new Response(null, { status: 403 });
    if (req.method === "DELETE") acting.delete(current.session.id);
    else if (req.method === "POST") {
      const body = await req.json().catch(() => null);
      const user = String(body?.user ?? "");
      if (user === admin.id || !isVerifiedUser(user))
        return new Response(null, { status: 404 });
      for (const [id, { until }] of acting)
        if (until <= Date.now()) acting.delete(id);
      acting.set(current.session.id, { user, until: Date.now() + 3_600_000 });
      console.log("The administrator acts as user", user);
    } else return new Response(null, { status: 405 });
    return Response.json({});
  }
  const canSignIn = `(EXISTS(SELECT 1 FROM account a WHERE a.userId=u.id AND (a.password IS NOT NULL OR a.providerId<>'credential'))
    OR EXISTS(SELECT 1 FROM passkey p WHERE p.userId=u.id))`;
  const invitation = z.union([
    z.object({ renew: z.string().min(1).max(128) }),
    z.object({
      name: z.string().trim().min(1).max(100),
      email: z.email().max(254),
    }),
  ]);
  /** Creates a person, who chooses a password with a link that works once. */
  async function invite(body: unknown) {
    const input = invitation.safeParse(body);
    if (!input.success) return new Response(null, { status: 400 });
    let id: string;
    if ("renew" in input.data) {
      // Never for people who already sign in, because it sets a password.
      const row = db
        .query<{ id: string }, [string]>(
          `SELECT id FROM "user" u WHERE id=? AND NOT ${canSignIn}`,
        )
        .get(input.data.renew);
      if (!row) return new Response(null, { status: 404 });
      id = row.id;
    } else {
      const { name } = input.data;
      const email = input.data.email.toLowerCase();
      if (await ctx.internalAdapter.findUserByEmail(email))
        return new Response(null, { status: 409 });
      id = (
        await ctx.internalAdapter.createUser(
          // The administrator vouches for the address.
          { name, email, emailVerified: true },
          { method: "admin" },
        )
      ).id;
    }
    const token = random();
    await ctx.internalAdapter.createVerificationValue({
      identifier: "reset-password:" + token,
      value: id,
      expiresAt: new Date(Date.now() + 3 * 86_400_000),
    });
    return Response.json(
      { link: origin + "/#invite=" + token },
      { status: 201 },
    );
  }
  /** The administrator sees everyone, other people see themselves. */
  function people(user: Person) {
    return db
      .query<Person & { verified: number; invited: number }, [string, number]>(
        `SELECT id,name,email,emailVerified AS verified,NOT ${canSignIn} AS invited
         FROM "user" u WHERE id=? OR ?=1 ORDER BY createdAt`,
      )
      .all(user.id, Number(user.id === admin.id))
      .map((row) => ({
        ...row,
        verified: !!row.verified,
        invited: !!row.invited,
        admin: row.id === admin.id,
        self: row.id === user.id,
      }));
  }
  const bearer = requireMcpAuth(
    // The plugin types only miss that identifiers are stored hashed.
    auth as unknown as Parameters<typeof requireMcpAuth>[0],
    async (_, claims) =>
      Response.json({ client: claims.azp, user: claims.sub }),
    { resource },
  );
  /** Checks an OAuth access token. Otherwise returns the sign-in challenge. */
  async function agent(req: Request, useToken = true) {
    const headers = new Headers(req.headers);
    if (!useToken) headers.delete("authorization");
    const response = await bearer(
      new Request(resource, { method: "POST", headers }),
    );
    return response.ok
      ? ((await response.json()) as { client: string; user: string })
      : response;
  }
  /** Ends the sign-in of a client, so its next one asks for approval again. */
  const endSignIn = db.transaction((client: string, user: string) => {
    for (const table of [
      "oauthAccessToken",
      "oauthRefreshToken",
      "oauthConsent",
    ])
      db.query(`DELETE FROM "${table}" WHERE clientId=? AND userId=?`).run(
        client,
        user,
      );
  });
  function client(id: string) {
    const row = db
      .query<{ name: string | null; redirectUris: string }, [string]>(
        'SELECT name,redirectUris FROM "oauthClient" WHERE clientId=?',
      )
      .get(id);
    return row && { name: row.name?.trim() || "Agent" };
  }
  /** Registration is open to every local program, so unused clients expire. */
  function dropUnusedClients() {
    db.query(
      `DELETE FROM "oauthClient" WHERE createdAt<? AND clientId NOT IN (SELECT clientId FROM "oauthConsent")`,
    ).run(new Date(Date.now() - 86_400_000).toISOString());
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
    if (path === "/impersonate") return impersonate(req);
    if (path === "/people") {
      const user = await session(req);
      if (!user) return new Response(null, { status: 401 });
      if (req.method === "GET") return Response.json(people(user));
      if (req.method !== "POST") return new Response(null, { status: 405 });
      return user.id === admin.id
        ? invite(await req.json().catch(() => null))
        : new Response(null, { status: 403 });
    }
    if (path.startsWith("/.well-known/")) return forward(req);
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
      if (!user) return new Response(null, { status: 401 });
      if (user.actor && req.method !== "GET")
        return new Response(null, { status: 403 });
      return avatar.handle(req, user.id);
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
              actor: user.actor?.name ?? null,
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
      "oauth2/authorize",
      "oauth2/consent",
      "oauth2/token",
      "oauth2/register",
      "oauth2/revoke",
      "jwks",
    ];
    if (!path.startsWith("/api/auth/") || !allowed.includes(endpoint))
      return new Response(null, { status: 404 });
    // These would change the administrator's own account, not the person's.
    if (
      !["sign-out", "get-session"].includes(endpoint) &&
      (await session(req))?.actor
    )
      return new Response(null, { status: 403 });
    if (endpoint === "oauth2/register") dropUnusedClients();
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
    return forward(req);
  }
  function forward(req: Request) {
    const headers = new Headers(req.headers);
    headers.set("x-literalo-ip", "127.0.0.1");
    return auth.handler(new Request(req, { headers }));
  }
  sync?.start();
  return {
    replicate: sync?.replicate,
    sharesAccounts: () => !!sync?.joined(),
    /** Unsynced account changes, or nothing when accounts only exist here. */
    snapshot() {
      if (!sync || sync.refused()) return;
      // Settings are never synced, so the file carries them as they are.
      const local: Record<string, Record<string, string>> = {
        "accounts.sqlite": { installation: "", mail_settings: "" },
        "service-accounts.sqlite": { registration_settings: "" },
      };
      return sync
        .snapshot()
        .map((source) => ({ ...source, tables: local[source.file] ?? {} }));
    },
    restore: (read: ReadRows) => sync?.restore(read) ?? 0,
    flush: () => sync?.cycle(),
    unsynced: () => (sync && !sync.refused() ? sync.waiting() : 0),
    formerAdmins: db
      .query<{ id: string }, []>("SELECT id FROM former_admins")
      .all()
      .map(({ id }) => id),
    handle,
    session,
    agent,
    client,
    endSignIn,
    adminId: admin.id,
    launch: setup ? origin + "/#setup=" + setup : origin + "/",
    findVerifiedUsers,
    searchVerifiedUsers,
    isVerifiedUser,
  };
}
