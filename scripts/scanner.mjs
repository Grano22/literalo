// Runs a security scanner from its official release: node scripts/scanner.mjs gitleaks git
// The file is only used when its SHA-256 is the one written down here.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Update a version together with its sums, from the checksums of the release.
const scanners = {
  gitleaks: {
    version: "8.30.1",
    address: (version, os, arch) =>
      `https://github.com/gitleaks/gitleaks/releases/download/v${version}/gitleaks_${version}_${os}_${arch}.tar.gz`,
    sums: {
      "darwin-arm64":
        "b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5",
      "darwin-x64":
        "dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709",
      "linux-arm64":
        "e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080",
      "linux-x64":
        "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb",
    },
  },
  "osv-scanner": {
    version: "2.8.0",
    address: (version, os, arch) =>
      `https://github.com/google/osv-scanner/releases/download/v${version}/osv-scanner_${os}_${arch.replace("x64", "amd64")}`,
    sums: {
      "darwin-arm64":
        "43dae2cfd45e3ccddeef50218a098a89b35e6f72aad500b94095cea58fad3ee8",
      "darwin-x64":
        "50661472be93586c427e9bcb285663570e1498f1fa6524e3de539cf6fe23b784",
      "linux-arm64":
        "ec0fa80a543d7d932b9dbc2e8dab5ccf683a10ca236dde51070509bb04a43f63",
      "linux-x64":
        "8ef2f8645e489d8801cfa658c6e7baca2a51e8972170a09e80bedd4ccb768494",
    },
  },
};
const [name, ...args] = process.argv.slice(2);
const scanner = Object.hasOwn(scanners, name ?? "") && scanners[name];
const sum = scanner && scanner.sums[`${process.platform}-${process.arch}`];
if (!sum) {
  console.error(
    scanner
      ? `${name} is not set up for ${process.platform}-${process.arch}`
      : `Use one of: ${Object.keys(scanners).join(", ")}`,
  );
  process.exit(2);
}
const folder = join(
  ...[dirname(fileURLToPath(import.meta.url)), "../node_modules/.cache"],
  ...["scanners", `${name}-${scanner.version}`],
);
const address = scanner.address(
  ...[scanner.version, process.platform, process.arch],
);
const file = join(folder, address.split("/").at(-1));
const archive = file.endsWith(".tar.gz");
if (!existsSync(file)) {
  console.error(`Downloading ${name} ${scanner.version}`);
  const response = await fetch(address);
  if (!response.ok) throw Error(`${address}: ${response.status}`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, Buffer.from(await response.arrayBuffer()), {
    mode: archive ? 0o600 : 0o700,
  });
}
// Checked every time, because the folder can be written to by others.
if (createHash("sha256").update(readFileSync(file)).digest("hex") !== sum) {
  console.error(`${file} is not the official file. Delete it and try again.`);
  process.exit(2);
}
if (archive) {
  const { status } = spawnSync("tar", ["-xzf", file, "-C", folder, name]);
  if (status) throw Error("Could not unpack " + file);
}
const run = spawnSync(archive ? join(folder, name) : file, args, {
  stdio: "inherit",
});
if (run.error) throw run.error;
process.exit(run.status ?? 1);
