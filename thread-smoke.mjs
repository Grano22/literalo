import assert from "node:assert/strict";
/** Threads have a type that is chosen, shown and used as a filter. */
export async function checkThreads(p, shot) {
  const dialog = p.locator("dialog");
  const save = async () => {
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
  };
  const entry = (title) => p.locator("article").filter({ hasText: title });
  const filter = p.getByRole("group", { name: "Filter by thread type" });
  await entry("Ideas").getByText("General").waitFor();
  assert.equal(await filter.count(), 0, "one type needs no filter");

  await p.getByRole("button", { name: "+ New Discussion" }).click();
  await dialog.getByRole("radio").first().waitFor();
  assert.equal(await dialog.getByRole("radio").count(), 6);
  assert.ok(await dialog.getByRole("radio", { name: "General" }).isChecked());
  await p.locator("[name=title]").fill("Who else does this?");
  await dialog.getByRole("radio", { name: "General" }).focus();
  for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowRight");
  assert.ok(
    await dialog.getByRole("radio", { name: "Market analysis" }).isChecked(),
  );
  await shot("thread-types");
  await save();
  const market = entry("Who else does this?");
  await market.getByText("Market analysis").waitFor();

  await filter.getByRole("button", { name: "Market analysis 1" }).click();
  await entry("Ideas").waitFor({ state: "detached" });
  await market.getByRole("button", { name: "Edit" }).click();
  await dialog.getByRole("radio", { name: "Technology research" }).check();
  await save();
  await p.getByRole("heading", { name: "No matches" }).waitFor();
  await filter.getByRole("button", { name: "All 2" }).click();
  await market.getByText("Technology research").waitFor();
  await filter.getByRole("button", { name: "Technology research 1" }).waitFor();
  // The remaining checks follow the first thread.
  await filter.getByRole("button", { name: "General 1" }).click();
  await market.waitFor({ state: "detached" });
}
