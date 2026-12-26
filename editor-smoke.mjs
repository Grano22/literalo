import assert from "node:assert/strict";
export async function checkEditor(p) {
  const tags = p.getByRole("textbox", { name: "Tags", exact: true });
  await tags.fill("Design");
  await tags.press("Enter");
  await tags.fill("design, UI, Tools");
  await p.getByRole("button", { name: "Remove tag UI" }).click();
  await p
    .getByRole("button", { name: "Remove tag UI" })
    .waitFor({ state: "hidden" });
  assert.deepEqual(
    await p
      .locator("dialog .tag-chip")
      .allTextContents()
      .then((xs) => xs.map((s) => s.replace("×", "").trim())),
    ["Design", "Tools"],
  );
  await tags.fill("Research");
  await tags.blur();
  await p.getByRole("button", { name: "Remove tag Research" }).waitFor();
  assert.equal(await p.locator("dialog .tag-chip").count(), 3);
  const type = p.locator("dialog select").first();
  await type.click();
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  assert.equal(await type.inputValue(), "Open source");
}
