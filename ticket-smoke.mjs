import assert from "node:assert/strict";
/** A ticket moves through its stages, is edited and discussed on its page. */
export async function checkTicket(p, shot) {
  const page = p.locator("lit-ticket");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const field = (name) => page.getByRole("textbox", { name, exact: true });
  const current = page.locator(".stages [aria-current=step]");
  const stage = async (name) => {
    for (let i = 0; (await current.innerText()).trim() !== name; i++) {
      assert.ok(i < 60, "the stage should be " + name);
      await p.waitForTimeout(50);
    }
  };
  await stage("Draft");
  await click("Next: In Study");
  await stage("In Study");
  await click("Developing");
  await stage("Developing");
  assert.equal(await page.locator(".stages .done").count(), 3);
  const close = page.getByLabel("Close this ticket");
  for (const [status, meaning] of [
    ["Archived", "kept for later"],
    ["Abandoned", "was given up"],
    ["Canceled", "decided not to do this"],
  ]) {
    await close.selectOption(status);
    await page.getByRole("heading", { name: status }).waitFor();
    await page.getByText(meaning).waitFor();
    assert.equal(await current.count(), 0);
  }
  await click("Reopen as Draft");
  await stage("Draft");
  assert.equal(await close.inputValue(), "");

  await field("Plan").fill("Keep a queue\nMerge by field");
  await field("Plan").blur();
  await p.getByText("Saved · Plan").waitFor();
  await page.getByRole("button", { name: "Copy Plan" }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Copy Usage" }).count(),
    0,
  );

  // People, times and tags.
  await page.getByRole("combobox", { name: "Assignee" }).fill("Ada Lovelace");
  await page.getByRole("combobox", { name: "Owner" }).fill("Platform team");
  await p.getByText("Saved · Assignee").waitFor();
  await page.getByLabel("From", { exact: true }).fill("2027-05-12");
  await p.getByText("Saved · Owner").waitFor();
  await page.getByLabel("To", { exact: true }).fill("2027-05-01");
  await p.getByText("Saved · From").waitFor();
  await page.getByLabel("Tags").fill("offline,");
  await page.getByText("The end is before the start.").waitFor();
  await page.getByLabel("To", { exact: true }).fill("2027-06-03");
  await page.getByLabel("Tags").focus();
  await p.getByText("Saved · To").waitFor();
  await page.locator(".tag-chip", { hasText: "offline" }).waitFor();

  // A failed comment keeps its text, and a repeated one is added once.
  const comment = page.getByLabel("Add a comment");
  await comment.fill("Tested on a train");
  await page.locator("input[type=file]").setInputFiles({
    name: "trace.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("trace"),
  });
  await p.route("**/rpc/save", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await click("Comment");
  await page.getByText(/Could not confirm save/).waitFor();
  assert.equal(await comment.inputValue(), "Tested on a train");
  await p.unroute("**/rpc/save");
  await click("Comment");
  await page.getByRole("button", { name: "Download trace.txt" }).waitFor();
  // Live updates may show the comment before the answer arrives.
  for (let i = 0; await comment.inputValue(); i++) {
    assert.ok(i < 60, "a sent comment empties the field");
    await p.waitForTimeout(50);
  }
  assert.equal(await page.locator(".comments li").count(), 1);
  await page.locator(".comments").getByText("Administrator").waitFor();
  await shot("ticket");
  for (const width of [375, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "the page fits " + width,
    );
  }
  await p.locator(".breadcrumbs").getByText("Tickets").click();
  await p.locator(".board").waitFor();
  await p
    .getByRole("button", { name: "View Offline queue", exact: true })
    .click();
  await stage("Draft");
}
