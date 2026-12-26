import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchFile, isPublic } from "./fetch-file";

const png = Buffer.from("89504e470d0a1a0a00000000", "hex");
const home = mkdtempSync(join(tmpdir(), "lit-fetch-"));
let server: ReturnType<typeof Bun.serve>;
let options: object;
let hits = 0;
beforeAll(async () => {
  const [key, cert] = [join(home, "key.pem"), join(home, "cert.pem")];
  await Bun.$`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${key} -out ${cert} -days 2 -subj /CN=files.test -addext subjectAltName=DNS:files.test`.quiet();
  const ca = await Bun.file(cert).text();
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    tls: { key: Bun.file(key), cert: ca },
    fetch(request) {
      hits++;
      const { pathname } = new URL(request.url);
      if (pathname === "/my%20icon.png") return new Response(png);
      if (pathname === "/moved")
        return new Response(null, {
          status: 302,
          headers: { Location: "/my%20icon.png" },
        });
      if (pathname === "/inside")
        return new Response(null, {
          status: 302,
          headers: { Location: "https://169.254.169.254/latest/meta-data" },
        });
      if (pathname === "/loop")
        return new Response(null, {
          status: 302,
          headers: { Location: "/loop" },
        });
      if (pathname === "/large") return new Response(Buffer.alloc(3_000_000));
      if (pathname === "/page") return new Response("<!doctype html><p>Hi");
      return new Response(null, { status: 404 });
    },
  });
  options = {
    ca,
    anyPort: true,
    resolve: async () => ["127.0.0.1"],
    allowed: (address: string) => address === "127.0.0.1",
  };
});
afterAll(() => {
  void server.stop(true);
  rmSync(home, { recursive: true });
});
const get = (path: string) =>
  fetchFile(`https://files.test:${server.port}${path}`, options);

test("files arrive with their name, also after a redirect", async () => {
  for (const path of ["/my%20icon.png", "/moved"]) {
    const file = await get(path);
    expect(file.name).toBe("my icon.png");
    expect(Buffer.compare(file.bytes, png)).toBe(0);
  }
});
test("other answers are refused with a reason", async () => {
  for (const [path, problem] of [
    ["/inside", "blocked"],
    ["/loop", "failed"],
    ["/large", "large"],
    ["/page", "page"],
    ["/none", "missing"],
  ])
    await expect(get(path)).rejects.toThrow(problem);
});
test("a certificate for another name is refused", async () => {
  await expect(
    fetchFile(`https://other.test:${server.port}/my%20icon.png`, options),
  ).rejects.toThrow();
});
test("names and addresses inside the network are never contacted", async () => {
  const before = hits;
  const resolve = async () => ["127.0.0.1"];
  for (const address of [
    "https://localhost/",
    "https://127.0.0.1/",
    "https://0x7f.1/",
    "https://[::1]/",
    "https://[::ffff:127.0.0.1]/",
    "https://rebound.test/",
  ])
    await expect(fetchFile(address, { resolve })).rejects.toThrow("blocked");
  await expect(
    fetchFile("https://mixed.test/", {
      resolve: async () => ["93.184.216.34", "10.0.0.1"],
    }),
  ).rejects.toThrow("blocked");
  await expect(fetchFile("https://files.test:8443/")).rejects.toThrow(
    "blocked",
  );
  for (const address of [
    "http://files.test/",
    "file:///etc/passwd",
    "https://me:secret@files.test/",
    "nothing",
  ])
    await expect(fetchFile(address)).rejects.toThrow("address");
  expect(hits).toBe(before);
});
test("only addresses of the internet are public", () => {
  for (const address of ["93.184.216.34", "2606:4700::1111"])
    expect(isPublic(address)).toBeTrue();
  for (const address of [
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "172.31.0.1",
    "192.168.1.1",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::ffff:8.8.8.8",
    "64:ff9b::a00:1",
    "fc00::1",
    "fe80::1",
    "2002:7f00:1::",
    "2001:db8::1",
  ])
    expect(isPublic(address)).toBeFalse();
});
