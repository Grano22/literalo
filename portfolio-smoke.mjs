import assert from "node:assert/strict";
/** Every value of a project is edited on its page, without a dialog. */
export async function checkPortfolio(p, shot) {
  const field = (name) =>
    p.locator("lit-portfolio").getByRole("textbox", { name, exact: true });
  const shows = async (name, value) => {
    for (let i = 0; (await field(name).inputValue()) !== value; i++) {
      assert.ok(i < 60, name + " should show " + value);
      await p.waitForTimeout(50);
    }
  };
  const stored = () =>
    p.evaluate(async () => {
      const response = await fetch("/rpc/list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const { json } = await response.json();
      return json.items.find(({ title }) => title.startsWith("Atlas"));
    });
  /** Waits for the stored value, because older messages may still show. */
  const saved = async (name, value) => {
    for (let i = 0; (await stored()).data[name] !== value; i++) {
      assert.ok(i < 60, name + " should be saved as " + value);
      await p.waitForTimeout(50);
    }
    await p.getByText("Saved · " + name).waitFor();
  };
  assert.equal(
    await p.getByRole("button", { name: "Edit", exact: true }).count(),
    0,
  );
  assert.equal(
    await field("License").getAttribute("placeholder"),
    "e.g. MIT or proprietary",
  );
  await field("License").fill("MIT");
  await field("License").press("Enter");
  await saved("License", "MIT");
  // Leaving a field saves it, and quick edits do not lose each other.
  await field("Stable").fill("1.1.0");
  await field("Beta").fill("1.2.0-beta.2");
  await field("Description").fill("One line\nand another");
  await field("Description").blur();
  await saved("Description", "One line\nand another");
  let item = await stored();
  assert.equal(item.data.License, "MIT");
  assert.equal(item.data.Stable, "1.1.0");
  assert.equal(item.data.Beta, "1.2.0-beta.2");
  assert.equal(item.data.Description, "One line\nand another");
  // Enter during a slow save is not lost.
  await p.route("**/rpc/save", async (route) => {
    await new Promise((done) => setTimeout(done, 300));
    await route.continue();
  });
  await field("Alpha").fill("0.1.0");
  await field("Alpha").press("Enter");
  await field("Alpha").fill("0.2.0");
  await field("Alpha").press("Enter");
  await saved("Alpha", "0.2.0");
  await p.unroute("**/rpc/save");
  await field("License").fill("Oops");
  await field("License").press("Escape");
  await shows("License", "MIT");
  await field("License").fill("GPL");
  await field("License").press("Enter");
  await saved("License", "GPL");
  await p.getByRole("button", { name: "Undo", exact: true }).click();
  await shows("License", "MIT");
  // The name is required.
  await field("Name").fill("  ");
  await field("Name").press("Enter");
  await p.getByText("Enter a value to continue.").waitFor();
  await field("Name").press("Escape");
  await shows("Name", "Atlas");
  // Another window changes the same field while this one is typing.
  const elsewhere = async (data) => {
    const item = await stored();
    await p.evaluate(
      (item) =>
        fetch("/rpc/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ json: { key: crypto.randomUUID(), item } }),
        }),
      { ...item, data: { ...item.data, ...data } },
    );
  };
  await field("License").fill("Mine");
  await elsewhere({ License: "Theirs", LTS: "1.0.4" });
  await shows("LTS", "1.0.4");
  assert.equal(await field("License").inputValue(), "Mine", "typing stays");
  await field("License").press("Enter");
  await p.getByText(/Changed elsewhere to “Theirs”/).waitFor();
  await field("License").press("Enter");
  await saved("License", "Mine");
  item = await stored();
  assert.equal(item.data.License, "Mine");
  assert.equal(item.data.LTS, "1.0.4", "other changes stay");
  // A failed save keeps the text and can be repeated.
  await p.route("**/rpc/save", (route) => route.abort());
  await field("License").fill("BSD");
  await field("License").press("Enter");
  await p.getByText("Not saved. Your text is still here.").waitFor();
  assert.equal(await field("License").inputValue(), "BSD");
  await p.unroute("**/rpc/save");
  await p.getByRole("button", { name: "Try again" }).click();
  await saved("License", "BSD");
  assert.equal((await stored()).data.License, "BSD");
  await p.getByText("Not saved.").waitFor({ state: "hidden" });
  await p.getByRole("button", { name: "Edit style guide" }).click();
  await p.getByRole("button", { name: "Cancel", exact: true }).click();
  await p.getByRole("button", { name: "Dismiss", exact: true }).click();
  // Labels and IDs stay unique next to the closed dialog.
  assert.deepEqual(
    await p.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map(({ id }) => id);
      return ids.filter((id, index) => ids.indexOf(id) !== index);
    }),
    [],
  );
  await shot("portfolio");
  for (const width of [375, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
}
