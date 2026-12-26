import { expect, test } from "bun:test";
import { item } from "../packages/shared/index.ts";

const ticket = (data) =>
  item.safeParse({
    id: crypto.randomUUID(),
    kind: "Ticket",
    parent: crypto.randomUUID(),
    title: "Pay",
    revision: 0,
    data: { Status: "Draft", ...data },
  });
test("tickets name people and days", () => {
  const good = {
    Assignee: "Ada",
    Owner: "Platform team",
    From: "2027-05-12",
    To: "2027-05-12",
    Tags: "a, b",
  };
  expect(ticket(good).success).toBe(true);
  for (const [data, reason] of [
    [{ From: "soon" }, /Use a day like/],
    [{ From: "2027-02-30" }, /Use a day like/],
    [{ From: "2027-05-12", To: "2027-05-11" }, /must not be before/],
    [{ Assignee: "a".repeat(121) }, /up to 120/],
  ])
    expect(ticket(data).error.issues[0].message).toMatch(reason);
});
