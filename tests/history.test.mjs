import { expect, test } from "bun:test";
import {
  ago,
  months,
  rhythm,
  span,
  timeline,
} from "../features/workspace/web/features/history.ts";

const point = (at) => ({ id: crypto.randomUUID(), at, changes: [] });
const points = [
  point("2026-03-01T12:00:00Z"),
  point("2026-03-11T12:00:00Z"),
  point("2026-03-05T12:00:00Z"),
];
const day = 86_400_000;

test("orders points newest first with the time between them", () => {
  const rows = timeline(points);
  expect(rows.map(({ at }) => at.slice(8, 10))).toEqual(["11", "05", "01"]);
  expect(rows.map(({ since }) => since)).toEqual([6 * day, 4 * day, null]);
  expect(timeline()).toEqual([]);
});
test("tells the rhythm only from enough points", () => {
  expect(rhythm(points)).toBe(5 * day);
  expect(rhythm(points.slice(1))).toBeNull();
});
test("counts twelve months and ignores older points", () => {
  const counts = months(
    [...points, point("2025-03-15T12:00:00Z"), point("2025-04-15T12:00:00Z")],
    new Date(2026, 2, 20),
  );
  expect(counts).toHaveLength(12);
  expect(counts[11].count).toBe(3);
  expect(counts[0].count).toBe(1);
  expect(counts.reduce((sum, { count }) => sum + count, 0)).toBe(4);
});
test("writes times for people", () => {
  const now = Date.parse("2026-03-11T12:00:00Z");
  expect(ago("2026-03-10T12:00:00Z", "en", now)).toBe("yesterday");
  expect(ago("2026-03-11T12:05:00Z", "en", now)).toBe("this minute");
  expect(span(6 * day, "en")).toBe("6 days");
  expect(span(day, "en")).toBe("1 day");
});
