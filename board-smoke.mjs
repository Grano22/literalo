import assert from "node:assert/strict";
/** Tickets move by dragging, and their fields are copied or selected. */
export async function checkBoard(p, ticket, shot) {
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const section = (name) =>
    p
      .locator(".board section")
      .filter({ has: p.getByRole("heading", { level: 3, name }) });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    "only the board scrolls sideways",
  );
  const pasted = () => p.evaluate(() => navigator.clipboard.readText());
  const field = ticket
    .locator(".copy-field")
    .filter({ hasText: "Comprehensive description" });
  await field.getByRole("button", { name: /^Copy/ }).click();
  await field.getByText("Copied").waitFor();
  assert.equal(await pasted(), "Consider this");
  await ticket.getByRole("button", { name: "Copy ID" }).click();
  await ticket.locator(".ticket-id").getByText("Copied").waitFor();
  assert.match(await pasted(), /^[0-9a-f-]{36}$/);

  // Dragging inside a field selects its text.
  const text = await field.locator(".copy-text").boundingBox();
  await p.mouse.move(text.x + 13, text.y + 12);
  await p.mouse.down();
  await p.mouse.move(text.x + text.width - 4, text.y + 12, { steps: 6 });
  await p.mouse.up();
  assert.equal(
    (await p.evaluate(() => getSelection().toString())).trim(),
    "Consider this",
  );
  await p.getByText("Draft · 2").waitFor();

  // Holding it elsewhere drags it. Its own section changes nothing.
  const edge = { sourcePosition: { x: 6, y: 6 } };
  await ticket.dragTo(section(/^Draft/), edge);
  await p.getByText("Draft · 2").waitFor();
  assert.equal(await p.getByText(/^Moved/).count(), 0);
  const box = await ticket.boundingBox();
  await p.mouse.move(box.x + 6, box.y + 6);
  await p.mouse.down();
  const target = await section(/^In Study/).boundingBox();
  await p.mouse.move(target.x + 40, target.y + 60, { steps: 5 });
  // Browsers repeat dragover by themselves, Playwright only when moving.
  await p.mouse.move(target.x + 60, target.y + 70, { steps: 2 });
  await p
    .locator(".board section.over")
    .getByRole("heading", { level: 3, name: /^In Study/ })
    .waitFor();
  await shot("board");
  await p.mouse.up();
  await p.getByText("In Study · 1").waitFor();
  await p.getByText("Moved Ideas to In Study").waitFor();
  assert.equal(await p.locator(".over, .dragged").count(), 0);
  await p.getByRole("button", { name: "Undo move" }).click();
  await p.getByText("Draft · 2").waitFor();

  // The name drags too, although a click on it opens the ticket.
  await ticket
    .locator("h2 button")
    .dragTo(section(/^In Study/), { targetPosition: { x: 60, y: 90 } });
  await p.getByText("Moved Ideas to In Study").waitFor();
  assert.equal(await p.locator("lit-ticket").count(), 0);
  await p.getByRole("button", { name: "Undo move" }).click();
  await p.getByText("Draft · 2").waitFor();

  // What was dropped leaves the board, and the list still has it.
  assert.deepEqual(
    (await p.locator(".board h3").allInnerTexts()).map((x) =>
      x.split(" · ")[0].trim(),
    ),
    [
      ...["Draft", "In Study", "Prepared", "Developing", "Developed"],
      ...["Testing", "Review", "Merged", "Released", "Archived"],
    ],
  );
  await ticket.getByRole("combobox").selectOption("Canceled");
  await p.getByText("Moved Ideas to Canceled").waitFor();
  await p.getByText("Draft · 1").waitFor();
  assert.equal(await ticket.count(), 0);
  await p.getByText("1 abandoned or canceled ticket is not on").waitFor();
  await p.getByRole("button", { name: "Show all in the list" }).click();
  await ticket.waitFor();
  await p.getByRole("button", { name: "Board view" }).click();
  await p.getByRole("button", { name: "Undo move" }).click();
  await p.getByText("Draft · 2").waitFor();
  assert.equal(await p.locator(".off-board").count(), 0);
}
