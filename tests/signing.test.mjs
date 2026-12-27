// Release signatures, with a key that is made for the test and deleted after it.
import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check, createKey, sign } from "../scripts/signing.mjs";

const folder = mkdtempSync(join(tmpdir(), "lit-sign-"));
afterAll(() => {
  spawnSync("gpgconf", ["--homedir", folder, "--kill", "all"]);
  rmSync(folder, { recursive: true, force: true });
});
test.skipIf(!Bun.which("gpg"))(
  "files are signed with a part of the key",
  () => {
    const passphrase = "only for this test";
    const key = createKey("Test <test@literalo.invalid>", passphrase, folder);
    const other = createKey("Other <o@literalo.invalid>", passphrase, folder);
    const files = ["a b.zip", "SHA256SUMS"].map((name) => join(folder, name));
    for (const file of files) writeFileSync(file, "content");
    const options = { privateKey: key.private, passphrase };
    sign(files, key.public, options);
    expect(files.every((file) => existsSync(file + ".asc"))).toBe(true);

    // GitHub cannot make other keys with what it has.
    const listed = spawnSync("gpg", ["--show-keys", "--with-colons"], {
      input: key.private,
      encoding: "utf8",
    }).stdout;
    expect(listed).toMatch(/^sec:(?:[^:]*:){13}#/m);

    expect(() => check(files, other.public)).toThrow();
    expect(() => sign(files, other.public, options)).toThrow();
    expect(() =>
      sign(files, key.public, { ...options, passphrase: "wrong" }),
    ).toThrow();
    sign(files, key.public, options);
    appendFileSync(files[0], "!");
    expect(() => check(files, key.public)).toThrow();
  },
  30_000,
);
