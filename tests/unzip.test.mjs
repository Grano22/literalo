import { expect, test } from "bun:test";
import { unzip } from "../features/workspace/web/assets/unzip.ts";
import { zip } from "./zip.mjs";
import { assetType, licenseGap } from "../packages/shared/files.ts";

test("files are unpacked without their folders", async () => {
  const { entries, skipped } = await unzip(
    zip([
      { name: "icons/", data: "", method: 0 },
      { name: "icons/a.txt", data: "packed" },
      { name: "../../b.txt", data: "stored", method: 0 },
      { name: "__MACOSX/icons/._a.txt", data: "x" },
      { name: ".DS_Store", data: "x" },
    ]),
  );
  expect(entries.map(({ name }) => name)).toEqual(["a.txt", "b.txt"]);
  expect(new TextDecoder().decode(entries[0].bytes)).toBe("packed");
  expect(new TextDecoder().decode(entries[1].bytes)).toBe("stored");
  expect(skipped).toEqual([]);
});
test("a file that is too large, encrypted or damaged is skipped alone", async () => {
  const { entries, skipped } = await unzip(
    zip([
      { name: "bomb.txt", data: Buffer.alloc(50_000_000) },
      { name: "secret.txt", data: "x", flags: 1 },
      { name: "strange.txt", data: "x", method: 99 },
      { name: "fine.txt", data: "ok" },
    ]),
  );
  expect(entries.map(({ name }) => name)).toEqual(["fine.txt"]);
  expect(skipped).toEqual(["bomb.txt", "secret.txt", "strange.txt"]);
});
test("only the first 100 files are read", async () => {
  const files = Array.from({ length: 103 }, (_, i) => ({
    name: i + ".txt",
    data: "x",
  }));
  const { entries, left } = await unzip(zip(files));
  expect([entries.length, left]).toEqual([100, 3]);
});
test("something else is not an archive", async () => {
  await expect(unzip(new ArrayBuffer(10))).rejects.toThrow();
  await expect(unzip(new ArrayBuffer(4000))).rejects.toThrow();
});
test("the content decides about the type", () => {
  const text = (value) => new TextEncoder().encode(value);
  const png = Uint8Array.from(Buffer.from("89504e470d0a1a0a", "hex"));
  expect(assetType("photo.jpg", png)).toBe("image/png");
  expect(
    assetType("a.svg", text('<?xml version="1.0"?>\n<!-- x -->\n<svg/>')),
  ).toBe("image/svg+xml");
  for (const name of ["notes.md", "flow.mmd", "Shop.DSL", "a.drawio"])
    expect(assetType(name, text("# Hello"))).toBe("text/plain");
  expect(assetType("page.svg", text("<html><svg/></html>"))).toBeUndefined();
  expect(assetType("run.exe", text("MZ"))).toBeUndefined();
  expect(assetType("a.txt", Uint8Array.of(65, 0, 66))).toBeUndefined();
});
test("a license that asks for a name needs the author", () => {
  expect(licenseGap({})).toBe("License");
  expect(licenseGap({ License: "CC BY-SA 4.0" })).toBe("Author");
  expect(licenseGap({ License: "CC BY 4.0", Author: "Ada" })).toBe("");
  expect(licenseGap({ License: "CC0 1.0" })).toBe("");
});
