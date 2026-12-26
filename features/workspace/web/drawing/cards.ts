import type { Item } from "../../../../packages/shared";
import type { Of } from "./pieces";
import type { Tree, Ui } from "./ui";

export const cardKinds = ["custom", "feature", "task", "story"] as const;
export type CardKind = (typeof cardKinds)[number];
export type Card = Of<"card">;
export const cardColors = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
] as const;
export type CardColor = (typeof cardColors)[number];
/** Files know no empty values. */
export const only = <T extends object>(values: T) =>
  Object.fromEntries(
    Object.entries(values).filter(
      ([, x]) =>
        x !== undefined && x !== "" && !(Array.isArray(x) && !x.length),
    ),
  ) as Partial<T>;
export const cardSize = { width: 280, height: 116 };
/** Tasks and stories are tickets. A custom card stands for nothing else. */
export const recordKind = (kind: CardKind) =>
  kind === "custom" ? undefined : kind === "feature" ? "Feature" : "Ticket";

export const signs: Record<CardKind | "from", { d: string; color: string }> = {
  custom: { d: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3", color: "#506460" },
  feature: {
    d: "m12 3 2.6 5.6 6 .7-4.4 4.1 1.2 6-5.4-3-5.4 3 1.2-6-4.4-4.1 6-.7z",
    color: "#6b46b8",
  },
  task: { d: "M4 4h16v16H4zM8 12l3 3 5-6", color: "#1f5fbf" },
  story: { d: "M6 3h12v18l-6-5-6 5z", color: "#087568" },
  from: { d: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", color: "" },
};
/** Marks what is connected to a ticket or feature. */
const chain =
  "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.500 1.500M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.500";
/** How far a status is, from what happens to it. */
const tones: Record<string, CardColor> = {
  "In Study": "purple",
  Prepared: "purple",
  Developing: "blue",
  "In development": "blue",
  Developed: "blue",
  Testing: "orange",
  Review: "orange",
  Merged: "green",
  Released: "green",
  Stable: "green",
};
/** What a card takes from the ticket or feature that it stands for. */
export function cardOf({ kind, title, data }: Item) {
  const ticket = kind === "Ticket";
  const status = ticket
    ? data.Status
    : (data["Development status"] ?? data.State);
  const tags = (data.Tags ?? "").split(",").flatMap((x) => x.trim() || []);
  return {
    text: title,
    status: status?.slice(0, 100),
    tags: tags.slice(0, 30).map((x) => x.slice(0, 60)),
    // Only tickets know these, so the card of a feature keeps its own.
    ...(ticket && {
      from: data.From,
      to: data.To,
      assignee: data.Assignee,
      owner: data.Owner,
    }),
  };
}
/** The fields of a ticket that a card can change. */
export const ticketFields = ({
  status,
  tags,
  from,
  to,
  assignee,
  owner,
}: Partial<Card>): Record<string, string | undefined> => ({
  Status: status,
  Assignee: assignee,
  Owner: owner,
  From: from,
  To: to,
  Tags: tags?.join(", "),
});
/** The words on cards. The page replaces them with those of its language. */
export const cardWords = {
  custom: "Card",
  feature: "Feature",
  task: "Task",
  story: "Story",
  untitled: "Untitled",
  assignee: "Assignee",
  owner: "Owner",
  since: (day: string) => "From " + day,
  until: (day: string) => "Until " + day,
  label: (value: string) => value,
  locale: "en",
};
export function timeOf({ from, to }: Pick<Card, "from" | "to">) {
  if (!from && !to) return "";
  const { locale, since, until } = cardWords;
  const format = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  if (from && to) return format.formatRange(new Date(from), new Date(to));
  return from
    ? since(format.format(new Date(from)))
    : until(format.format(new Date(to!)));
}
const el = (cls: string, ...children: (Tree | false | undefined)[]): Tree => ({
  cls,
  children: children.filter((x) => x !== undefined && x !== false),
});
const person = (name: string, part: string) =>
  el(
    "row small-gap",
    el(
      "avatar mini",
      name
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => [...word][0] ?? "")
        .join("")
        .toUpperCase(),
    ),
    el("grow", el("small muted", part), el("small person", name)),
  );
function view(card: Card): Tree {
  const { kind, text, body, status, labels, tags, assignee, owner } = card;
  const time = timeOf(card);
  const tone = tones[status ?? ""] ?? "gray";
  return el(
    "fill ticket",
    el(
      "row small-gap" + (card.href ? " marked" : ""),
      el("kind", { d: signs[kind].d }),
      el("small muted strong", cardWords[kind]),
      !!card.record &&
        el("linked", { d: chain }, "#" + card.record.slice(0, 8)),
    ),
    !!labels?.length &&
      el("wrap", ...labels.map((x) => el("chip " + x.color, x.text))),
    el(text ? "heading" : "heading muted", text || cardWords.untitled),
    !!body && el("about muted", body),
    !!tags?.length && el("wrap", ...tags.map((x) => el("tag", x))),
    el("push"),
    !!(status || time) &&
      el(
        "wrap between",
        !!status && el("chip " + tone, cardWords.label(status)),
        !!time && el("row small-gap small", { d: signs.from.d }, time),
      ),
    !!(assignee || owner) &&
      el(
        "people",
        !!assignee && person(assignee, cardWords.assignee),
        !!owner && person(owner, cardWords.owner),
      ),
  );
}
const known = new WeakMap<Card, Ui>();
/** A card is laid out by the browser, like interface components. */
export function cardUi(card: Card): Ui {
  let ui = known.get(card);
  if (!ui) {
    const { width, height, fill, color, stroke, dash } = card;
    const tree = view(card);
    const edge = stroke
      ? { color: color ?? "#17302a", stroke, dash }
      : undefined;
    const tile = signs[card.kind].color;
    ui = { component: "", width, height, color: tile, fill, edge, tree };
    known.set(card, ui);
  }
  return ui;
}
