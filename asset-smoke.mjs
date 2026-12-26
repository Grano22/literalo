import assert from "node:assert/strict";
import { zip } from "./tests/zip.mjs";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 30"><script>document.title="broken"</script><circle cx="20" cy="15" r="12" fill="#0f968b"/></svg>`;
/** Starts on any page of the project Atlas and ends in its feature list. */
export async function checkAssets(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const library = p.locator("lit-library");
  const picker = library.getByLabel("Files", { exact: true });
  const staged = library.locator(".asset-staging li");
  const card = (name) =>
    library.locator(".asset-card").filter({ hasText: name });
  await button("Project Portfolio").click();
  await button("View assets · 0").click();
  await p.getByRole("heading", { name: "No assets yet" }).waitFor();
  assert.deepEqual(await p.locator(".breadcrumbs:visible li").allInnerTexts(), [
    "Projects",
    "Atlas",
    "Assets",
  ]);
  assert.match(
    new URL(p.url()).pathname,
    /^\/projects\/[a-f0-9-]{36}\/assets$/,
  );

  // A ZIP file and single files are checked, and only usable ones remain.
  await picker.setInputFiles([
    {
      name: "icons.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(
        zip([
          { name: "set/compass.svg", data: svg },
          { name: "set/dot.jpg", data: png },
          { name: "set/run.exe", data: "MZ" },
        ]),
      ),
    },
    { name: "photo.png", mimeType: "image/png", buffer: png },
  ]);
  await library.getByText("run.exe · Not supported.").waitFor();
  await staged.nth(2).waitFor();
  assert.equal(await staged.count(), 3);
  await staged.nth(2).getByRole("button", { name: "Remove photo.png" }).click();
  await library.getByLabel("Name of dot.png").fill("Dot");
  await library
    .getByRole("combobox", { name: "License" })
    .selectOption("CC BY 4.0");
  await shot("assets-add");
  await button("Add to assets").click();
  await library.getByText("Added to assets: 2").waitFor();
  assert.equal(await staged.count(), 0);
  await card("compass").getByText("! Author missing").waitFor();

  // Fetching is tested for real only as far as nothing leaves this computer.
  const address = library.getByLabel("Address of the file");
  await address.fill("https://localhost/logo.png");
  await button("Fetch").click();
  await library.getByText("not on the public internet").waitFor();
  await p.route("**/assets/fetch", (route) =>
    route.fulfill({
      body: png,
      headers: { "X-File-Name": encodeURIComponent("Grün.png") },
    }),
  );
  await address.fill("https://example.com/Gr%C3%BCn.png");
  await button("Fetch").click();
  await staged.first().waitFor();
  await p.unroute("**/assets/fetch");
  await library
    .getByRole("combobox", { name: "License" })
    .selectOption({ label: "Another license…" });
  await library.getByLabel("Name of the license").fill("House rules");
  await button("Add to assets").click();
  await card("Grün").getByText("House rules").waitFor();

  await library.getByRole("button", { name: /^Rights incomplete/ }).click();
  await card("Grün").waitFor({ state: "detached" });
  assert.equal(await library.locator(".asset-card").count(), 2);
  await card("compass")
    .locator("img")
    .evaluate((img) => img.decode());
  await shot("assets");
  await card("compass").click();

  // The page of one asset.
  const page = p.locator("lit-asset");
  await page.getByText("This license asks you to name the author").waitFor();
  assert.ok(await page.locator("img").evaluate((img) => img.naturalWidth > 0));
  assert.doesNotMatch(await p.title(), /broken/);
  await page.getByLabel("Author", { exact: true }).fill("Ada");
  await page.getByLabel("Author", { exact: true }).press("Enter");
  await p.getByText("Saved · Author").waitFor();
  await page.locator(".asset-gap").waitFor({ state: "detached" });
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    button("Download").click(),
  ]);
  assert.equal(download.suggestedFilename(), "compass.svg");
  const size = p.viewportSize();
  await p.setViewportSize({ width: 375, height: 700 });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await shot("asset-phone");
  await p.setViewportSize(size);
  await shot("asset");
  await button("Delete asset…").click();
  await button("Delete asset").click();
  await p.getByText("Deleted compass.").waitFor();
  assert.equal(await library.locator(".asset-card").count(), 2);
  await p.locator(".breadcrumbs:visible").getByText("Atlas").click();
  await button("View assets · 2").waitFor();
  await button("Features").click();
}
