import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { catalog } from "../features/workspace/web/drawing/catalog.ts";
import {
  iconMarkup,
  iconPattern,
  iconSets,
  perFile,
  search,
} from "../features/workspace/web/drawing/icons.ts";
import { board } from "../features/workspace/web/drawing/pieces.ts";

const root = "public/library/icons/";
const json = (path) => JSON.parse(readFileSync(root + path + ".json", "utf8"));
// The build prepares the library.
const ready = existsSync(root) ? test : test.skip;

ready("every component has its icon, and every name fits a file", () => {
  const names = Object.fromEntries(
    iconSets.map(({ id }) => [id, json(id + "/index")]),
  );
  const missing = catalog
    .flatMap(({ parts }) => parts)
    .filter(({ icon }) => {
      const [set, name] = icon.split(":");
      return !names[set]?.includes(name);
    });
  expect(missing).toEqual([]);
  for (const [set, all] of Object.entries(names)) {
    expect(all.filter((x) => !iconPattern.test(set + ":" + x))).toEqual([]);
    const last = Math.floor((all.length - 1) / perFile);
    expect(json(set + "/" + last).length).toBe(all.length - last * perFile);
  }
});
ready("icons hold nothing active, and share no names inside", () => {
  for (const { id } of iconSets) {
    const names = json(id + "/index");
    const seen = new Set();
    for (let i = 0; i * perFile < names.length; i++)
      for (const [body] of json(id + "/" + i)) {
        expect(body).not.toMatch(/<(script|style|image|foreignObject|a)\b/i);
        expect(body).not.toMatch(/\son\w+=|javascript:|href="[^#]|url\([^#]/i);
        const own = new Set(
          [...body.matchAll(/\sid="([^"]+)"/g)].map(([, name]) => name),
        );
        for (const [, name] of body.matchAll(/url\(#([^)]+)\)|href="#([^"]+)/g))
          if (name) expect(own.has(name)).toBe(true);
        for (const name of own) {
          expect(seen.has(name)).toBe(false);
          seen.add(name);
        }
      }
  }
});
test("a search finds all words, the closest name first", () => {
  const names = ["cloud-server", "server-cog", "server", "observer", "cloud"];
  expect(search(names, " Server ")).toEqual([
    "server",
    "server-cog",
    "observer",
    "cloud-server",
  ]);
  expect(search(names, "server cloud")).toEqual(["cloud-server"]);
  expect(search(names, "")).toBe(names);
});
test("icons take colors as text only", () => {
  const icon = { body: "<path/>", width: 24, height: 12 };
  const markup = iconMarkup(icon, { color: '"><script>' }, 48, 48);
  expect(markup).not.toContain("<script");
  expect(markup).toContain('viewBox="0 0 24 12"');
  const tile = iconMarkup(
    icon,
    { color: "#111111", tile: "#c2560c" },
    100,
    100,
  );
  expect(tile).toContain('fill="#c2560c"');
  expect(tile).toContain('color="#ffffff"');
  const box = { type: "icon", id: 1, z: 1, x: 0, y: 0, width: 9, height: 9 };
  expect(board.safeParse([{ ...box, icon: "lucide:server" }]).success).toBe(
    true,
  );
  expect(board.safeParse([{ ...box, icon: "../../rpc:x" }]).success).toBe(
    false,
  );
});
