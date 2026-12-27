import { lookup } from "node:dns/promises";
import { request } from "node:https";
import type { IncomingMessage } from "node:http";
import { BlockList, isIP } from "node:net";
import {
  assetType,
  isArchive,
  isLarge,
  maxArchiveSize,
  maxAssetSize,
  modelType,
} from "../../../packages/shared/files";

type Problem = "address" | "blocked" | "missing" | "large" | "page" | "failed";
export class Refused extends Error {
  constructor(readonly problem: Problem) {
    super(problem);
  }
}

const reserved = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  reserved.addSubnet(net, prefix, "ipv4");
// Some of these carry an IPv4 address inside, so they could lead back here.
for (const [net, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const)
  reserved.addSubnet(net, prefix, "ipv6");
const global = new BlockList();
global.addSubnet("2000::", 3, "ipv6");

/** Whether an address belongs to the public internet. */
export function isPublic(address: string) {
  const version = isIP(address);
  if (version === 4) return !reserved.check(address, "ipv4");
  return (
    version === 6 &&
    global.check(address, "ipv6") &&
    !reserved.check(address, "ipv6")
  );
}

/** Only tests replace these. */
type Network = {
  resolve: (host: string) => Promise<string[]>;
  allowed: (address: string) => boolean;
  anyPort: boolean;
  ca?: string;
};
const internet: Network = {
  resolve: async (host) =>
    (await lookup(host, { all: true })).map(({ address }) => address),
  allowed: isPublic,
  anyPort: false,
};

/** Connects to the address that was checked, so a name cannot change after. */
async function open(url: URL, network: Network, signal: AbortSignal) {
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Refused("address");
  if (url.port && !network.anyPort) throw new Refused("blocked");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [host]
    : await network.resolve(host).catch(() => {
        throw new Refused("missing");
      });
  if (!addresses.length || !addresses.every(network.allowed))
    throw new Refused("blocked");
  const [address] = addresses;
  return new Promise<IncomingMessage>((resolve, reject) => {
    const call = request(
      {
        // Always an IP address. The name is only used for TLS and the header.
        host: address,
        port: url.port || 443,
        path: url.pathname + url.search,
        servername: isIP(host) ? undefined : host,
        ca: network.ca,
        signal,
        headers: { Host: url.host, Accept: "*/*", "User-Agent": "Literalo" },
      },
      resolve,
    );
    call.on("error", reject);
    call.end();
  });
}

export async function fetchFile(address: string, options = {}) {
  const network = { ...internet, ...options };
  const signal = AbortSignal.timeout(15_000);
  if (!URL.canParse(address)) throw new Refused("address");
  let url = new URL(address);
  for (let hop = 0; hop < 4; hop++) {
    const response = await open(url, network, signal);
    const status = response.statusCode ?? 0;
    const next = response.headers.location;
    if (status >= 300 && status < 400 && next) {
      response.destroy();
      if (!URL.canParse(next, url)) throw new Refused("failed");
      url = new URL(next, url);
      continue;
    }
    if (status !== 200) {
      response.destroy();
      throw new Refused(
        status === 404 || status === 410 ? "missing" : "failed",
      );
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response) {
      chunks.push(chunk);
      size += chunk.length;
      const limit =
        isArchive(chunks[0]) ||
        modelType(url.pathname, chunks[0]) ||
        isLarge(assetType(url.pathname, chunks[0]))
          ? maxArchiveSize
          : maxAssetSize;
      if (size > limit) {
        response.destroy();
        throw new Refused("large");
      }
    }
    const bytes = Buffer.concat(chunks);
    if (/^\s*<(!doctype html|html)/i.test(bytes.toString("latin1", 0, 200)))
      throw new Refused("page");
    if (!size) throw new Refused("missing");
    const last = url.pathname.split("/").pop() || url.hostname;
    let name = last;
    try {
      name = decodeURIComponent(last);
    } catch {}
    return { name: name.replace(/[/\\\0]/g, "_").slice(-200), bytes };
  }
  throw new Refused("failed");
}
