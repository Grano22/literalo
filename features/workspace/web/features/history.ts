import type { HistoryPoint } from "../../../../packages/shared";

const day = 86_400_000;
const units = [
  ["year", 365 * day],
  ["month", 30 * day],
  ["day", day],
  ["hour", day / 24],
  ["minute", day / 1440],
] as const;
function measure(ms: number) {
  const [unit, size] =
    units.find(([, size]) => Math.abs(ms) >= size) ?? units.at(-1)!;
  return { unit, value: Math.round(ms / size) };
}
export function ago(at: string, locale: string, now = Date.now()) {
  const { unit, value } = measure(Date.parse(at) - now);
  // Clocks of two installations may differ, so nothing is in the future.
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
    Math.min(0, value),
    unit,
  );
}
export function span(ms: number, locale: string) {
  const { unit, value } = measure(ms);
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "long",
  }).format(value);
}
/** Newest first, each with the time since the point before it. */
export function timeline(points: HistoryPoint[] = []) {
  return [...points]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((point, i, all) => ({
      ...point,
      since: i ? Date.parse(point.at) - Date.parse(all[i - 1].at) : null,
    }))
    .reverse();
}
/** The average time between points, or null when there are too few to tell. */
export function rhythm(points: HistoryPoint[] = []) {
  if (points.length < 3) return null;
  const times = points.map(({ at }) => Date.parse(at));
  return (Math.max(...times) - Math.min(...times)) / (times.length - 1);
}
/** Counts the points in each of the last twelve calendar months. */
export function months(points: HistoryPoint[] = [], now = new Date()) {
  const index = (date: Date) => date.getFullYear() * 12 + date.getMonth();
  const counts = Array.from({ length: 12 }, (_, i) => ({
    start: new Date(now.getFullYear(), now.getMonth() - 11 + i, 1),
    count: 0,
  }));
  for (const { at } of points) {
    const slot = counts[11 - (index(now) - index(new Date(at)))];
    if (slot) slot.count++;
  }
  return counts;
}
