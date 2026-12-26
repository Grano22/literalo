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

  const asset = (name) => p.getByRole("group", { name, exact: true });
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const file = (name) => ({ name, mimeType: "image/png", buffer: png });
  const logo = asset("Logo");
  const picker = logo.locator("input");
  await picker.setInputFiles(file("first.png"));
  await logo.getByText("Replace").waitFor();
  await picker.setInputFiles({
    ...file("big.png"),
    buffer: Buffer.alloc(524289),
  });
  await logo.getByRole("alert").waitFor();
  assert.ok(await logo.getByText("first.png").isVisible());
  await picker.setInputFiles(file("logo.png"));
  await logo.getByText("logo.png").waitFor();
  assert.equal(await logo.locator("li").count(), 1);
  const pictures = asset("Pictures");
  const transfer = await p.evaluateHandle((bytes) => {
    const dt = new DataTransfer();
    for (const name of ["one.png", "two.png", "remove.png"]) {
      dt.items.add(
        new File([new Uint8Array(bytes)], name, { type: "image/png" }),
      );
    }
    return dt;
  }, Array.from(png));
  await pictures
    .locator(".drop")
    .dispatchEvent("drop", { dataTransfer: transfer });
  await pictures.getByRole("button", { name: "Remove remove.png" }).click();
  await pictures.getByText("remove.png").waitFor({ state: "hidden" });
  assert.equal(await pictures.locator("li").count(), 2);
  const brand = asset("Brand book");
  await brand
    .locator("input")
    .setInputFiles({
      name: "guide.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
  await brand.getByText("Replace").waitFor();
}
export async function checkStoredAssets(p) {
  for (const name of ["logo.png", "one.png", "two.png", "guide.pdf"]) {
    await p.getByRole("button", { name: "Download " + name }).waitFor();
  }
  assert.equal(await p.locator("article .tag-chip").count(), 3);
  const pending = p.waitForEvent("download");
  await p.getByRole("button", { name: "Download guide.pdf" }).click();
  assert.equal((await pending).suggestedFilename(), "guide.pdf");
}
