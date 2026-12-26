import assert from "node:assert/strict";
import { checkRoutes } from "./route-smoke.mjs";
import { checkTicket } from "./ticket-smoke.mjs";
/** A feature is read, edited, changed and connected on its own page. */
export async function checkFeature(p, shot) {
  const page = p.locator("lit-feature");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const stored = (title = "Sync") =>
    p.evaluate(async (title) => {
      const response = await fetch("/rpc/list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const { json } = await response.json();
      return json.items.find((item) => item.title === title);
    }, title);
  const until = async (check, what) => {
    for (let i = 0; !(await check()); i++) {
      assert.ok(i < 60, what);
      await p.waitForTimeout(50);
    }
  };
  const entry = p.locator("lit-feature-card");
  assert.equal(await entry.getByRole("button", { name: "Edit" }).count(), 0);
  await entry.getByRole("button", { name: "View Sync", exact: true }).click();
  await page.getByText("Feature added").waitFor();
  assert.ok(
    await p
      .getByRole("heading", { level: 1 })
      .evaluate((e) => e === document.activeElement),
    "the focus follows to the page",
  );

  // Editing in place corrects the state without a point in the history.
  await field("Version").fill("1.0.0");
  await field("Version").press("Enter");
  await until(
    async () => (await stored()).data.Version === "1.0.0",
    "the version is saved",
  );
  await field("Last change").fill("not a commit");
  await field("Last change").press("Enter");
  await page.getByText(/Enter a git commit hash/).waitFor();
  await field("Last change").press("Escape");
  assert.equal((await stored()).history.length, 1);

  // Recording a change patches the state and adds a point.
  await click("Record a change");
  const form = page.locator(".record-form");
  await form.getByRole("button", { name: "Save change" }).click();
  await form.getByText(/Change a value, or add/).waitFor();
  assert.equal(await form.getByLabel("Version").inputValue(), "1.0.0");
  await form.getByLabel("Version").fill("1.1.0");
  await form.getByLabel("State").selectOption("Stable");
  await form.getByLabel("Toggleable").check();
  await form.getByLabel("Git commit").fill("3f2a9c1d");
  await form.getByLabel("What changed, and why?").fill("Works offline now");
  await form.getByRole("button", { name: "Save change" }).click();
  await page.getByText("Change recorded").waitFor();
  const { data, history } = await stored();
  assert.equal(data.Version, "1.1.0");
  assert.equal(data.State, "Stable");
  assert.equal(data.Availability, "Toggleable, Restricted");
  assert.equal(data["Last change"], "3f2a9c1d");
  assert.equal(history.length, 2);
  assert.equal(history[1].by.name, "Administrator");
  assert.deepEqual(history[1].changes, [
    { field: "Availability", from: "Restricted", to: "Toggleable, Restricted" },
    { field: "Version", from: "1.0.0", to: "1.1.0" },
    { field: "State", from: "", to: "Stable" },
  ]);
  const newest = page.locator(".timeline > li").first();
  await newest.getByText("Works offline now").waitFor();
  assert.equal(await newest.locator("del").last().innerText(), "1.0.0");

  // Saving a record cannot rewrite the history.
  const answers = await p.evaluate(
    async (item) => {
      const send = async (path, json) =>
        (
          await (
            await fetch("/rpc/" + path, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                json: { key: crypto.randomUUID(), ...json },
              }),
            })
          ).json()
        ).json;
      const elsewhere = {
        ...item,
        id: crypto.randomUUID(),
        kind: "Ticket",
        revision: 0,
        data: { Status: "Draft", Feature: crypto.randomUUID() },
      };
      return [
        await send("save", { item: { ...item, history: [] } }),
        await send("save", { item: elsewhere }),
        await send("patch", {
          id: item.id,
          change: { data: { State: "Stable" } },
        }),
      ];
    },
    await stored(),
  );
  assert.deepEqual(answers, ["saved", "conflict", "conflict"]);
  assert.equal((await stored()).history.length, 2);

  // Tickets are created, disconnected and connected here.
  await click("New ticket");
  await p.locator("[name=title]").fill("Offline queue");
  await p.getByRole("button", { name: "Save", exact: true }).click();
  await p.locator("dialog").waitFor({ state: "hidden" });
  await page.getByText("0 of 1 tickets done").waitFor();
  assert.equal(
    (await stored("Offline queue")).data.Feature,
    (await stored()).id,
  );
  await click("Disconnect Offline queue");
  await page.getByText("No tickets are connected yet.").waitFor();
  await page.getByLabel("Ticket to connect").selectOption("Offline queue");
  await click("Connect");
  await click("Offline queue");
  await checkTicket(p, shot);
  const ticket = p.locator("lit-ticket");
  await ticket.getByRole("button", { name: "Feature · Sync" }).click();
  await page.getByText("0 of 1 tickets done").waitFor();
  await shot("feature");
  for (const width of [375, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "the page fits " + width,
    );
  }
  assert.deepEqual(
    await p.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map(({ id }) => id);
      return ids.filter((id, index) => ids.indexOf(id) !== index);
    }),
    [],
  );
  await checkRoutes(p);
  await entry.getByText("0 of 1 tickets done").waitFor();
  await entry.getByText("3f2a9c1", { exact: true }).waitFor();
  await shot("features");
}
