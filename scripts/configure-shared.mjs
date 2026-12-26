import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseEnv } from "node:util";
import { spawnSync } from "node:child_process";

const shared = resolve(process.env.LITERALO_SHARED_DIR || "../literalo-shared");
const secret = (bytes = 24) => randomBytes(bytes).toString("hex");
mkdirSync(shared, { recursive: true, mode: 0o700 });

function initialize(name, contents, mode = 0o600) {
  const path = join(shared, name);
  try {
    writeFileSync(path, contents, { flag: "wx", mode });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  return readFileSync(path, "utf8");
}

initialize("compose.yaml", readFileSync("deploy/shared/compose.yaml"), 0o644);
const password = initialize("postgres.password", secret() + "\n").trim();
const storage = parseEnv(
  initialize(
    ".env",
    `RUSTFS_ACCESS_KEY=literalo-${secret(8)}\nRUSTFS_SECRET_KEY=${secret()}\n`,
  ),
);
initialize(
  "app.env",
  `LITERALO_ADMIN_EMAIL=admin@literalo.test
LITERALO_MAILPIT=1
LITERALO_MAILPIT_PORT=1225
NODE_ENV=development
`,
);
const endpoint = "http://127.0.0.1:19200";
const bucket = "literalo-shared";
const accountsKey = randomBytes(32).toString("base64url");
const settings = JSON.parse(
  initialize(
    "sync.settings.json",
    JSON.stringify(
      {
        global: {
          database:
            "postgres://literalo:" +
            encodeURIComponent(password) +
            "@127.0.0.1:5644/literalo",
          namespace: "shared-" + secret(10),
          accountsKey,
          s3: {
            endpoint,
            bucket,
            region: "us-east-1",
            accessKeyId: storage.RUSTFS_ACCESS_KEY,
            secretAccessKey: storage.RUSTFS_SECRET_KEY,
          },
        },
        projects: {},
      },
      null,
      2,
    ) + "\n",
  ),
);
if (settings.global && !settings.global.accountsKey) {
  // Folders created before account sync existed get a key once.
  settings.global.accountsKey = accountsKey;
  const path = join(shared, "sync.settings.json");
  writeFileSync(path + ".new", JSON.stringify(settings, null, 2) + "\n", {
    mode: 0o600,
  });
  renameSync(path + ".new", path);
  console.log("Added an account sync key to sync.settings.json");
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: shared,
    stdio: "inherit",
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw Error(command + " exited with status " + result.status);
}
run("docker", ["compose", "config", "--quiet"]);
if (process.argv[2] === "up") {
  run("docker", ["compose", "up", "-d", "--wait", "--wait-timeout", "90"]);
  const env = {
    ...process.env,
    AWS_ACCESS_KEY_ID: storage.RUSTFS_ACCESS_KEY,
    AWS_SECRET_ACCESS_KEY: storage.RUSTFS_SECRET_KEY,
    AWS_DEFAULT_REGION: "us-east-1",
  };
  const request = ["--endpoint-url", endpoint, "s3api"];
  const exists = spawnSync(
    "aws",
    [...request, "head-bucket", "--bucket", bucket],
    { env, stdio: "ignore" },
  );
  if (exists.error) throw exists.error;
  if (exists.status !== 0)
    run("aws", [...request, "create-bucket", "--bucket", bucket], {
      env,
      stdio: "ignore",
    });
}
console.log("Shared Literalo configuration ready in " + shared);
