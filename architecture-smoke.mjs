import assert from "node:assert/strict";
/** Starts on any page of the project Atlas and ends in its feature list. */
export async function checkArchitecture(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const section = p.locator("lit-architecture");
  const type = (scope) => scope.getByRole("combobox", { name: "Diagram type" });
  const card = (name) =>
    section.locator(".asset-card").filter({ hasText: name });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 60"><rect x="5" y="15" width="30" height="30" fill="#0f968b"/><rect x="55" y="15" width="30" height="30" fill="#1f5fbf"/></svg>`;
  const upload = async (name, content) => {
    await section
      .getByLabel("Files", { exact: true })
      .setInputFiles({ name, mimeType: "", buffer: Buffer.from(content) });
    await section
      .getByRole("combobox", { name: "License" })
      .selectOption("Own work");
    await button("Add to assets").click();
    // The message may still be the one of the file before.
    await section.locator(".asset-staging").waitFor({ state: "detached" });
    await section.getByText("Added to assets: 1").waitFor();
  };
  await button("Project Portfolio").click();
  await section.getByText("High-level design, C4 model").waitFor();
  await button("Add diagram").click();
  assert.equal(await type(section).inputValue(), "High-level design");
  await upload("shop.svg", svg);
  await type(section).selectOption("Sequence");
  await upload("checkout.mmd", "sequenceDiagram\n  Shop->>Bank: <pay>");
  await type(section).selectOption("Custom");
  await section.getByLabel("Custom type").fill("Event storming");
  await upload("events.svg", svg);
  await type(section).selectOption("C4 Container");
  await button("Close").click();
  await section.locator(".diagram-add").waitFor({ state: "detached" });
  assert.deepEqual(await section.locator("h3").allInnerTexts(), [
    "Design",
    "Behavior",
    "Other",
  ]);
  await card("shop").getByText("High-level design").waitFor();
  await card("events").getByText("Event storming").waitFor();
  await shot("architecture");

  // A source shows its text, and the type can change.
  await card("checkout").click();
  const page = p.locator("lit-asset");
  await page.getByText("Shop->>Bank: <pay>").waitFor();
  await type(page).selectOption("C4 Dynamic");
  await p.getByText("Saved · Diagram type").waitFor();
  await p.locator(".breadcrumbs:visible").getByText("Atlas").click();
  await section.getByRole("heading", { name: "C4 model" }).waitFor();

  // Drawing keeps the chosen type.
  await button("Add diagram").click();
  await type(section).selectOption("Network");
  await button("Add illustration").click();
  const designer = p.locator("lit-designer");
  await button("License and type").click();
  assert.equal(await type(designer).inputValue(), "Network");
  await p.keyboard.press("Escape");
  // A diagram starts with the edges of its usual size.
  const format = designer.getByRole("combobox", { name: "Format" });
  assert.equal(await format.inputValue(), "Diagram");
  await button("Shape").click();
  await button("Cloud").click();
  await button("Insert in the middle").click();
  await designer.getByLabel("Name", { exact: true }).fill("Office network");
  await button("Save illustration").click();
  await p.getByText("Saved Office network.").waitFor();
  await p.locator(".breadcrumbs:visible").getByText("Atlas").click();
  await card("Office network").getByText("Network", { exact: true }).waitFor();
  const size = p.viewportSize();
  await p.setViewportSize({ width: 375, height: 700 });
  await button("Add diagram").click();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.setViewportSize(size);
  await shot("architecture-add");
  await button("Features").click();
}
