import { appPath } from "../../../packages/shared";
import { Component, Injectable, signal, inject } from "@angular/core";
import {
  form,
  FormField,
  applyWhen,
  required,
  email,
  minLength,
  maxLength,
  pattern,
} from "@angular/forms/signals";
import { createAuthClient } from "better-auth/client";
import { passkeyClient } from "@better-auth/passkey/client";

type User = {
  id: string;
  name: string;
  email: string;
  admin: boolean;
  avatar: string | null;
  /** The administrator who is acting as this person. */
  actor: string | null;
};
type Info = {
  user: User | null;
  google: boolean;
  sso: boolean;
  registration: boolean;
  setup: boolean;
};
const passkeys = createAuthClient({
  baseURL: location.origin,
  plugins: [passkeyClient()],
});
const headings = {
  setup: $localize`Set up administrator`,
  login: $localize`Sign in`,
  register: $localize`Create account`,
  forgot: $localize`Request password reset`,
  reset: $localize`Reset password`,
  settings: $localize`Account settings`,
  preferences: $localize`Settings`,
  change: $localize`Change password`,
};
type Screen = keyof typeof headings;
// The rest of a signed request is added again by the server.
const authorization = (search: string) => {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  for (const key of [
    "response_type",
    "client_id",
    "redirect_uri",
    "scope",
    "state",
    "code_challenge",
    "code_challenge_method",
    "resource",
    "nonce",
  ])
    for (const value of from.getAll(key)) to.append(key, value);
  return "/api/auth/oauth2/authorize?" + to;
};
class RateLimited extends Error {}
class AdminExists extends Error {}
async function request(path: string, body?: object) {
  const response = await fetch(
    path.startsWith("/") ? path : "/api/auth/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (response.status === 429) throw new RateLimited();
  if (path === "/account/setup" && response.status === 409)
    throw new AdminExists();
  if (!response.ok) throw Error("Request failed");
  return response.json();
}
// Re-encoding also removes location and camera metadata.
async function squareImage(file: File) {
  const source = await createImageBitmap(file);
  const side = Math.min(source.width, source.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas
    .getContext("2d")!
    .drawImage(
      source,
      (source.width - side) / 2,
      (source.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
  source.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("Encoding failed"))),
      "image/webp",
      0.9,
    ),
  );
}
@Injectable({ providedIn: "root" })
export class Account {
  info = signal<Info | null>(null);
  screen = signal<Screen>("login");
  error = signal("");
  notice = signal("");
  busy = signal(false);
  keys = signal<{ id: string; name: string }[]>([]);
  /** The agent request to answer. Empty when registration is off. */
  approving = signal<string | null>(null);
  /** Where to go after signing in. Always a path of this application. */
  private next = "/";
  private token = "";
  private updates = new BroadcastChannel("literalo-account");
  constructor() {
    this.updates.onmessage = () => location.reload();
  }
  async init() {
    const params = new URLSearchParams(location.hash.slice(1));
    const { pathname: page, search } = location;
    const failed = new URLSearchParams(location.search).has("error");
    // Links to a page survive the sign-in. Everything else is used once.
    if (appPath.test(page)) this.next = page;
    history.replaceState(null, "", this.next);
    const info: Info = await request("/account");
    if (page === "/agent-closed") this.approving.set("");
    if (page === "/agent-sign-in" || page === "/agent-approve") {
      this.next = authorization(search);
      if (info.user && page === "/agent-approve")
        this.approving.set(search.slice(1));
      else if (info.user) location.replace(this.next);
      else this.notice.set($localize`Sign in to answer the agent.`);
    }
    if (params.has("verify")) {
      try {
        await request(
          "verify-email?token=" + encodeURIComponent(params.get("verify")!),
        );
        this.notice.set($localize`Email verified. Sign in to continue.`);
      } catch {
        this.error.set(
          $localize`This verification link is invalid or expired. Sign in to request another.`,
        );
      }
    }
    if (params.has("invite")) {
      this.token = params.get("invite")!;
      this.notice.set($localize`Choose a password to finish your account.`);
      this.screen.set("reset");
    } else if (params.has("reset")) {
      this.token = params.get("reset")!;
      this.screen.set("reset");
    } else if (info.setup && params.has("setup")) {
      this.token = params.get("setup")!;
      this.screen.set("setup");
    } else if (failed) this.error.set($localize`Sign-in was unsuccessful.`);
    this.info.set(info);
    return info.user;
  }
  async run(action: () => Promise<void>, failure: string) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set("");
    this.notice.set("");
    try {
      await action();
    } catch (e) {
      this.error.set(
        e instanceof RateLimited
          ? $localize`Too many attempts. Try again later.`
          : e instanceof AdminExists
            ? $localize`An administrator already exists in the external database. Restart Literalo to use it.`
            : failure,
      );
    } finally {
      this.busy.set(false);
    }
  }
  reload() {
    this.updates.postMessage("session");
    location.replace(this.next);
  }
  async stopActing() {
    await fetch("/impersonate", { method: "DELETE" });
    location.assign("/");
  }
  async settings() {
    this.screen.set("settings");
    await this.run(
      async () => {
        this.keys.set(await request("passkey/list-user-passkeys"));
      },
      $localize`Could not load passkeys.`,
    );
  }
  avatarUrl() {
    const version = this.info()?.user?.avatar;
    return version ? "/account/avatar?v=" + version : null;
  }
  private async saveAvatar(init: RequestInit) {
    const response = await fetch("/account/avatar", init);
    if (!response.ok) throw Error("Request failed");
    const { avatar } = await response.json();
    this.info.update(
      (info) =>
        info && { ...info, user: info.user && { ...info.user, avatar } },
    );
  }
  uploadAvatar(file: File) {
    return this.run(
      async () => {
        await this.saveAvatar({
          method: "POST",
          body: await squareImage(file),
        });
      },
      $localize`Could not use this picture. Choose a PNG, JPEG, WebP or AVIF image.`,
    );
  }
  removeAvatar() {
    return this.run(
      () => this.saveAvatar({ method: "DELETE" }),
      $localize`Could not remove the picture.`,
    );
  }
  logout() {
    return this.run(
      async () => {
        await request("sign-out", {});
        this.reload();
      },
      $localize`Could not sign out.`,
    );
  }
  async submit(data: {
    name: string;
    email: string;
    password: string;
    current: string;
  }) {
    const { password, current } = data;
    let address = data.email.trim();
    const screen = this.screen();
    await this.run(
      async () => {
        switch (screen) {
          case "setup": {
            const result = await request("/account/setup", {
              token: this.token,
              password,
            });
            address = result.email;
            break;
          }
          case "register":
            await request("sign-up/email", {
              email: address,
              name: data.name.trim(),
              password,
            });
            this.screen.set("login");
            this.notice.set(
              $localize`Check your inbox to verify your email before signing in.`,
            );
            return;
          case "forgot":
            await request("request-password-reset", {
              email: address,
              redirectTo: location.origin + "/",
            });
            this.screen.set("login");
            this.notice.set(
              $localize`If the account can receive email, a reset link is on its way.`,
            );
            return;
          case "reset":
            await request("reset-password", {
              token: this.token,
              newPassword: password,
            });
            this.info.update((i) => i && { ...i, user: null });
            this.screen.set("login");
            this.notice.set($localize`Password updated. Sign in again.`);
            return;
          case "change":
            await request("change-password", {
              currentPassword: current,
              newPassword: password,
              revokeOtherSessions: true,
            });
            this.screen.set("settings");
            this.notice.set($localize`Password updated.`);
            return;
        }
        await request("sign-in/email", { email: address, password });
        this.reload();
      },
      screen === "login"
        ? $localize`Check your credentials and verify your email.`
        : screen === "reset"
          ? $localize`This link may have expired. Request a new one.`
          : $localize`Unable to complete this request. Check the details and try again.`,
    );
  }
  provider(provider: string) {
    return this.run(
      async () => {
        const result = await request("sign-in/social", {
          provider,
          callbackURL: location.origin + this.next,
          errorCallbackURL: location.origin + "/?error=1",
          disableRedirect: true,
        });
        const url = new URL(result.url);
        if (url.protocol !== "https:") throw Error();
        location.assign(url.href);
      },
      $localize`This provider is unavailable.`,
    );
  }
  passkey(enroll: boolean) {
    return this.run(
      async () => {
        const result = enroll
          ? await passkeys.passkey.addPasskey({ name: "Literalo passkey" })
          : await passkeys.signIn.passkey();
        if (!result.data) throw Error();
        if (!enroll) {
          this.reload();
          return;
        }
        this.keys.set(await request("passkey/list-user-passkeys"));
      },
      $localize`Passkey operation cancelled or unavailable. For enrollment, sign in again first.`,
    );
  }
  remove(id: string) {
    return this.run(
      async () => {
        await request("passkey/delete-passkey", { id });
        this.keys.set(this.keys().filter((key) => key.id !== id));
      },
      $localize`Could not remove passkey.`,
    );
  }
}
@Component({
  selector: "lit-account",
  imports: [FormField],
  templateUrl: "./account.html",
})
export class AccountPanel {
  account = inject(Account);
  headings = headings;
  model = signal({ name: "", email: "", password: "", current: "" });
  fields = form(this.model, (root) => {
    const mode = this.account.screen;
    applyWhen(
      root,
      () => mode() === "register",
      (r) => {
        required(r.name);
        pattern(r.name, /\S/);
        maxLength(r.name, 100);
      },
    );
    applyWhen(
      root,
      () => ["login", "register", "forgot"].includes(mode()),
      (r) => {
        required(r.email);
        email(r.email);
      },
    );
    applyWhen(
      root,
      () => mode() === "change",
      (r) => required(r.current),
    );
    applyWhen(
      root,
      () => mode() !== "forgot",
      (r) => {
        required(r.password);
        minLength(r.password, 15);
        maxLength(r.password, 128);
      },
    );
  });
  go(mode: Screen) {
    this.fields().reset({
      name: "",
      email: this.model().email,
      password: "",
      current: "",
    });
    this.account.screen.set(mode);
    this.account.notice.set("");
    this.account.error.set("");
  }
  async submit(event: Event) {
    event.preventDefault();
    if (this.fields().invalid()) return;
    const mode = this.account.screen();
    await this.account.submit(this.model());
    if (mode !== this.account.screen())
      this.fields().reset({
        name: "",
        email: this.model().email,
        password: "",
        current: "",
      });
  }
}
