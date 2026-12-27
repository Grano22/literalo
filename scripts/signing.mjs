// Signs releases with GPG.
//   node scripts/signing.mjs setup          Creates your key once and gives GitHub a part of it
//   node scripts/signing.mjs sign <file…>   Writes <file>.asc and checks it
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

export const publicKey = ".github/signing-key.asc";
const environment = "release";

const gpg = (args, { home, input } = {}) =>
  execFileSync("gpg", ["--batch", "--yes", "--quiet", ...args], {
    env: { ...process.env, ...(home && { GNUPGHOME: home }) },
    input: input ?? "",
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
  });
/** The passphrase goes through a pipe, so no other process can list it. */
const secret = ["--pinentry-mode", "loopback", "--passphrase-fd", "0"];
/** Runs with an own empty keyring, which is deleted afterwards. */
function withKeyring(run) {
  const home = mkdtempSync(join(tmpdir(), "lit-gpg-"));
  try {
    return run(home);
  } finally {
    spawnSync("gpgconf", ["--homedir", home, "--kill", "all"]);
    rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** A main key that certifies, and below it one that only signs. */
export function createKey(who, passphrase, home) {
  const run = (...args) =>
    gpg([...secret, ...args], { home, input: passphrase });
  const made = run(
    ...[
      "--status-fd",
      "1",
      "--quick-generate-key",
      who,
      "ed25519",
      "cert",
      "5y",
    ],
  );
  const id = /KEY_CREATED \w (\w+)/.exec(made)[1];
  run("--quick-add-key", id, "ed25519", "sign", "2y");
  return {
    id,
    public: gpg(["--armor", "--export", id], { home }),
    // Without the main key, which stays where it was made.
    private: run("--armor", "--export-secret-subkeys", id),
  };
}
/** Fails unless the key that is public signed exactly this file. */
export function check(files, key) {
  withKeyring((home) => {
    gpg(["--import"], { home, input: key });
    for (const file of files)
      gpg(["--trust-model", "always", "--verify", file + ".asc", file], {
        home,
      });
  });
}
export function sign(files, key, { privateKey, passphrase = "" } = {}) {
  const write = (file, args, options) =>
    gpg(
      [...args, "--armor", "--detach-sign", "--output", file + ".asc", file],
      options,
    );
  if (privateKey)
    withKeyring((home) => {
      gpg(["--import"], { home, input: privateKey });
      for (const file of files)
        write(file, secret, { home, input: passphrase });
    });
  else {
    // Your own keyring, which asks for the passphrase itself.
    const id = /^fpr:+(\w+)/m.exec(
      gpg(["--show-keys", "--with-colons"], { input: key }),
    )[1];
    for (const file of files) write(file, ["--local-user", id]);
  }
  check(files, key);
}

const setting = (name) =>
  execFileSync("git", ["config", "--get", name], { encoding: "utf8" }).trim();
const github = (args, input = "") =>
  execFileSync("gh", args, { input, stdio: ["pipe", "ignore", "inherit"] });
async function ask(question) {
  const lines = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  spawnSync("stty", ["-echo"], { stdio: "inherit" });
  try {
    return await lines.question(question);
  } finally {
    spawnSync("stty", ["echo"], { stdio: "inherit" });
    lines.close();
    console.log();
  }
}
async function setup() {
  if (existsSync(publicKey))
    throw Error(`${publicKey} exists. Delete it first to replace the key.`);
  if (!process.stdin.isTTY) throw Error("Run this in your own terminal.");
  // Before a key is made, so that nothing is left over without a sign-in.
  github(["auth", "status"]);
  const who = `${setting("user.name")} (Literalo releases) <${setting("user.email")}>`;
  console.log(
    `This makes a key for ${who}. The name and address become public.`,
  );
  const passphrase = await ask("New passphrase, at least 12 characters: ");
  if (passphrase.length < 12) throw Error("The passphrase is too short.");
  if (passphrase !== (await ask("Once more: ")))
    throw Error("The passphrases differ.");
  const key = createKey(who, passphrase);
  const path = `repos/{owner}/{repo}/environments/${environment}`;
  github(
    ["api", "--method", "PUT", path, "--input", "-"],
    JSON.stringify({
      deployment_branch_policy: {
        ...{ protected_branches: false, custom_branch_policies: true },
      },
    }),
  );
  github([
    ...["api", "--method", "POST", path + "/deployment-branch-policies"],
    ...["-f", "name=main"],
  ]);
  const save = (name, value) =>
    github(["secret", "set", name, "--env", environment], value);
  save("GPG_PRIVATE_KEY", key.private);
  save("GPG_PASSPHRASE", passphrase);
  writeFileSync(publicKey, key.public);
  console.log(`
Done. The key is ${key.id}.
The main key is only in your own keyring. Keep a copy in a safe place:
  gpg --armor --export-secret-keys ${key.id}
Commit ${publicKey}. From then on, releases are signed.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command, ...files] = process.argv.slice(2);
  try {
    if (command === "setup") await setup();
    else if (command === "sign" && files.length) {
      const { GPG_PRIVATE_KEY, GPG_PASSPHRASE, CI } = process.env;
      if (!existsSync(publicKey) || (CI && !GPG_PRIVATE_KEY))
        throw Error("There is no key yet. Run npm run signing once.");
      sign(files, readFileSync(publicKey, "utf8"), {
        privateKey: GPG_PRIVATE_KEY,
        passphrase: GPG_PASSPHRASE,
      });
      console.log(`Signed ${files.length} files`);
    } else throw Error("Use setup, or sign with files.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
