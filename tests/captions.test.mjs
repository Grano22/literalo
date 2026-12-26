import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { captionOf } from "../features/workspace/web/drawing/caption.ts";
import {
  catalog,
  spokenParts,
} from "../features/workspace/web/drawing/catalog.ts";
import { marksOf } from "../features/workspace/web/drawing/marks.ts";
import {
  geometryOf,
  inkOf,
  lettersAt,
  touches,
} from "../features/workspace/web/drawing/pieces.ts";
import { fromSvg, toSvg } from "../features/workspace/web/drawing/svg.ts";

const icon = (more) => ({
  ...{ type: "icon", id: 1, z: 1, x: 100, y: 100, width: 72, height: 72 },
  ...{ icon: "lucide:radio", tile: "#0f766e", text: "SSE" },
  ...more,
});
const boxOf = (piece) => captionOf(piece, geometryOf(piece));

test("captions are below or above, with their words in the middle", () => {
  for (const ribbon of [undefined, "#087568"])
    for (const above of [undefined, true]) {
      const piece = icon({ above, ...(ribbon && { ribbon }) });
      const box = boxOf(piece);
      if (above) expect(box.y + box.height).toBe(-6);
      else expect(box.y).toBe(78);
      const { middle, x } = lettersAt(piece, geometryOf(piece));
      expect(middle).toBeCloseTo(box.y + box.height / 2);
      expect(x).toBe(36);
      // All of it is painted again when it changes, and it can be clicked.
      const ink = inkOf(piece, geometryOf(piece));
      expect(ink.y).toBeLessThan(100 + box.y);
      expect(ink.y + ink.height).toBeGreaterThan(100 + box.y + box.height);
      const point = { x: 136, y: 100 + box.y + 4 };
      expect(touches(piece, geometryOf(piece), point, 1)).toBe(2);
    }
});
test("a ribbon is as wide as its picture or its words, and can be read", () => {
  expect(boxOf(icon({ ribbon: "#17302a" })).width).toBe(72);
  const long = icon({ ribbon: "#17302a", text: "Long polling" });
  expect(boxOf(long).width).toBeGreaterThan(90);
  const color = (more) => lettersAt(icon(more), geometryOf(icon(more))).color;
  expect(color({ ribbon: "#17302a" })).toBe("#ffffff");
  expect(color({ ribbon: "#fff1a1" })).toBe(color({}));
  expect(color({ ribbon: "#17302a", letterColor: "#e2b100" })).toBe("#e2b100");
});
test("hidden captions keep their words and take no room", () => {
  const piece = icon({ bare: true, ribbon: "#17302a" });
  expect(boxOf(piece)).toBeUndefined();
  const labels = [{ text: "Risk", color: "red" }];
  const top = (more) => {
    const labelled = icon({ labels, ...more });
    return marksOf(labelled, geometryOf(labelled))[0].y;
  };
  expect(top({ bare: true })).toBe(78);
  expect(top({ above: true })).toBe(78);
  expect(top({})).toBeGreaterThan(95);
  const svg = toSvg({ pieces: [piece] }, "Board", () => geometryOf(piece));
  expect(svg).not.toContain("<text");
  expect(fromSvg(svg).pieces).toEqual([piece]);
});
test("the saved picture has the ribbon behind the words", () => {
  const piece = icon({ ribbon: "#c65d00", above: true });
  const svg = toSvg({ pieces: [piece] }, "Board", () => geometryOf(piece));
  const ribbon = svg.indexOf('fill="#c65d00"');
  expect(ribbon).toBeGreaterThan(0);
  expect(svg.indexOf("<text")).toBeGreaterThan(ribbon);
});
test("components have usual protocols, and names that differ", () => {
  const known = catalog.flatMap(({ parts }) => parts.map((x) => x.name));
  for (const name of [
    ...["HTTP", "HTTP long polling", "SSE", "WebSocket", "WebTransport"],
    ...["WebRTC", "RPC", "gRPC", "GraphQL", "MQTT", "AMQP", "SSO", "SAML"],
  ])
    expect(known).toContain(name);
  for (const { parts } of catalog)
    expect(new Set(parts.map((x) => x.name)).size).toBe(parts.length);
  const labels = readFileSync("features/workspace/web/labels.ts", "utf8");
  for (const name of spokenParts)
    expect(labels).toContain("$localize`" + name + "`");
});
