// Decision records, PDF, Markdown and the filters in the browser.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { pdf, richPdf } from "./pdf-files.mjs";
import { endAll, project, start } from "./server.mjs";

const home = mkdtempSync(join(tmpdir(), "lit-documents-"));
const password = randomUUID();
const shots = process.env.SMOKE_SHOTS;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const server = await start(home, 4374);
  const admin = server.client();
  await admin.post("/account/setup", { token: server.setup, password });
  await admin.signIn("admin@literalo.invalid", password);
  const app = project("Atlas");
  assert.equal(await admin.save(app), "saved");

  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("dialog", (dialog) => errors.push("dialog " + dialog.message()));
  page.on("request", (request) => {
    if (!/^(blob:|data:|http:\/\/localhost:4374\/)/.test(request.url()))
      errors.push("request " + request.url());
  });
  await page.goto(server.origin + "/projects/" + app.id);
  await page.getByLabel("Email *").fill("admin@literalo.invalid");
  await page.getByLabel("Password *").fill(password);
  await page.keyboard.press("Enter");
  const section = page.locator("lit-architecture");
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  await button("Add decision (ADR)", section).waitFor();
  errors.length = 0;

  // Decision records have their own way in, and their own group.
  await button("Add decision (ADR)", section).click();
  assert.equal(
    await section.getByRole("combobox", { name: "Diagram type" }).count(),
    0,
  );
  const add = async (files) => {
    await section.getByLabel("Files", { exact: true }).setInputFiles(
      files.map(([name, content]) => ({
        name,
        mimeType: "",
        buffer: Buffer.from(content),
      })),
    );
    await section
      .getByRole("combobox", { name: "License" })
      .selectOption("Own work");
    await button("Add to assets", section).click();
    await section.locator(".asset-staging").waitFor({ state: "detached" });
    await section.getByText("Added to assets: " + files.length).waitFor();
  };
  // As programs write them: with parts of fonts inside.
  const program = await browser.newPage();
  await program.setContent(
    "<p>Dane tekstowe są trudne!</p><p>Zażółć gęślą jaźń</p><p style='font-family:serif'>The last line</p>",
  );
  const real = await program.pdf();
  await program.close();
  const long = Array.from({ length: 40 }, (_, i) => "Decision text " + (i + 1));
  await add([
    [
      "0007 Tiles.md",
      "# ADR 0007\n\n**Status** · Accepted\n\n<img src=https://a.invalid/x.png onerror=alert(1)>\n\n[Spec](../specs/x.md) [Site](https://a.invalid)\n",
    ],
    // Above 2 MiB it is stored in parts.
    ["0008 Storage.pdf", pdf(long, { padding: 3 * 1024 * 1024 })],
    ["0009 Locked.pdf", pdf(["Secret words"], { password: "open me" })],
    ["0010 Broken.pdf", "%PDF-1.4\nnothing"],
    ["0011 Rich.pdf", richPdf()],
    ["0012 Real.pdf", real],
  ]);
  await button("Close", section).click();
  await button("Add diagram", section).click();
  await add([["flow.mmd", "graph TD\n a-->b"]]);
  await button("Close", section).click();
  const groups = () => section.locator(".diagram-groups h3").allInnerTexts();
  assert.deepEqual(await groups(), ["Design", "Decisions"]);

  assert.deepEqual(
    await section
      .locator("section")
      .last()
      .locator(".asset-card > *:not(lit-preview)")
      .allInnerTexts(),
    [
      "0007 Tiles",
      "Text",
      "0008 Storage",
      "PDF",
      "0009 Locked",
      "PDF",
      "0010 Broken",
      "PDF",
      "0011 Rich",
      "PDF",
      "0012 Real",
      "PDF",
    ],
  );

  // Chips: one, several, all.
  const chips = section.getByRole("group", { name: "Kinds of diagrams" });
  const chip = (name) => chips.getByRole("button", { name });
  await chip("Decisions · 6").click();
  await section
    .getByRole("heading", { name: "Design" })
    .waitFor({ state: "detached" });
  assert.equal(
    await chip("Decisions · 6").getAttribute("aria-pressed"),
    "true",
  );
  if (shots) await section.screenshot({ path: join(shots, "decisions.png") });
  await chip("Design · 1").click();
  await section.getByRole("heading", { name: "Design" }).waitFor();
  assert.deepEqual(await groups(), ["Design", "Decisions"]);
  await chip("Show all").click();
  await chip("Show all").waitFor({ state: "detached" });

  // Markdown, formatted and as it was written.
  const open = (name) =>
    section.locator(".asset-card").filter({ hasText: name }).click();
  const back = () =>
    page.locator(".breadcrumbs:visible").getByText("Atlas").click();
  await open("0007 Tiles");
  const text = page.locator("lit-document");
  await text.getByRole("heading", { name: "ADR 0007", level: 3 }).waitFor();
  assert.equal(await text.locator("img, script, [onerror]").count(), 0);
  assert.equal(await text.getByRole("link").count(), 1);
  assert.equal(
    await text.getByRole("link").getAttribute("rel"),
    "noopener noreferrer",
  );
  if (shots) await page.screenshot({ path: join(shots, "markdown.png") });
  await button("Show source").click();
  await page.locator("pre.asset-text").getByText("# ADR 0007").waitFor();
  await back();

  // A PDF: only pages in view are drawn, and their text can be read.
  await open("0008 Storage");
  const reader = page.locator("lit-pdf");
  const drawn = () => reader.locator(".pdf-page[data-drawn] canvas").count();
  const sheet = (n) =>
    reader.getByRole("region", { name: "Page " + n, exact: true });
  await sheet(1).getByText("Decision text 1", { exact: true }).waitFor();
  await reader.locator(".pdf-page[data-drawn]").first().waitFor();
  assert.equal(await reader.getByRole("region").count(), 40);
  assert.ok((await drawn()) < 8, "Too many pages are drawn");
  const inked = await sheet(1)
    .locator("canvas")
    .evaluate((canvas) => {
      const { data } = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height);
      let dark = 0;
      for (let i = 0; i < data.length; i += 4)
        if (data[i] < 100 && data[i + 3] > 200) dark++;
      return dark;
    });
  assert.ok(inked > 500, "The page is empty: " + inked);
  // The invisible words lie where the page shows them.
  const word = await sheet(1)
    .getByText("Decision text 1", { exact: true })
    .boundingBox();
  const paper = await sheet(1).boundingBox();
  const near = (a, b, what) =>
    assert.ok(Math.abs(a - b) < 0.02, `${what}: ${a} and ${b}`);
  near((word.x - paper.x) / paper.width, 60 / 595, "left");
  near(
    (word.y + word.height - paper.y) / paper.height,
    (842 - 695) / 842,
    "bottom",
  );
  if (shots) await page.screenshot({ path: join(shots, "pdf.png") });
  const number = reader.getByRole("textbox", { name: "Page" });
  await number.fill("30");
  await number.press("Enter");
  await sheet(30).getByText("Decision text 30").waitFor();
  assert.equal(await number.inputValue(), "30");
  await sheet(1)
    .getByText("Decision text 1", { exact: true })
    .waitFor({ state: "detached" });
  assert.ok((await drawn()) < 8, "Pages are not forgotten");
  await button("Next page", reader).click();
  await page.waitForFunction(
    () => document.querySelector("lit-pdf input").value === "31",
  );
  const width = () => sheet(31).evaluate((box) => box.offsetWidth);
  const before = await width();
  const wide = (wanted) =>
    page.waitForFunction(
      (wanted) =>
        Math.abs(
          document.querySelectorAll(".pdf-page")[30].offsetWidth - wanted,
        ) < 2,
      wanted,
    );
  const zoom = reader.getByRole("combobox", { name: "Zoom" });
  await button("Zoom out", reader).click();
  assert.ok((await width()) < before);
  assert.equal(await number.inputValue(), "31");
  await zoom.selectOption("wide");
  await wide(before);
  await number.fill("99");
  await number.press("Enter");
  assert.equal(await number.inputValue(), "31");
  await page.setViewportSize({ width: 375, height: 700 });
  await page.waitForFunction(
    (old) => document.querySelector(".pdf-page").offsetWidth < old,
    before,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "The page is too wide",
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await back();
  // The page is opened again where it was read.
  await open("0008 Storage");
  await sheet(31).getByText("Decision text 31", { exact: true }).waitFor();
  assert.equal(await number.inputValue(), "31");
  await back();
  await open("0010 Broken");
  await reader.getByRole("alert").getByText("could not be shown").waitFor();
  await button("Download").waitFor();
  await back();
  // A locked one asks until the password is right.
  await open("0009 Locked");
  const secret = reader.getByLabel("This PDF is locked. Enter its password.");
  await secret.fill("wrong");
  await secret.press("Enter");
  await reader.getByText("This password does not open it.").waitFor();
  await secret.fill("open me");
  await secret.press("Enter");
  await sheet(1).getByText("Secret words").waitFor();
  await back();
  // It is asked for once, until the page is loaded again.
  await open("0009 Locked");
  await sheet(1).getByText("Secret words").waitFor();
  assert.equal(await secret.count(), 0);
  await back();
  await checkReader();

  async function checkReader() {
    await open("0011 Rich");
    const at = (n) => reader.getByRole("region", { name: "Page " + n });
    await at(1).getByText("Cover page").waitFor();
    await reader.locator(".pdf-page[data-drawn]").first().waitFor();
    // Pages have the names that the document gives them.
    assert.equal(await number.inputValue(), "i");
    await reader.getByText("1 of 4", { exact: true }).waitFor();
    const reached = (label) =>
      page.waitForFunction(
        (label) => document.querySelector("lit-pdf input").value === label,
        label,
      );
    /** How many points of a color a page has. */
    const colored = (n, wanted) =>
      at(n)
        .locator("canvas")
        .first()
        .evaluate((canvas, wanted) => {
          const { data } = canvas
            .getContext("2d")
            .getImageData(0, 0, canvas.width, canvas.height);
          let count = 0;
          for (let i = 0; i < data.length; i += 4)
            if (wanted.every((x, j) => Math.abs(data[i + j] - x) < 8)) count++;
          return count;
        }, wanted);
    assert.ok((await colored(1, [255, 0, 0])) > 1000, "a layer that is on");
    assert.equal(await colored(1, [0, 0, 255]), 0, "a layer that is off");
    if (shots) await page.screenshot({ path: join(shots, "pdf-rich.png") });

    // Links: inside, to the web, and nothing else.
    const links = at(1).getByRole("link");
    assert.deepEqual(
      await links.evaluateAll((all) =>
        all.map((x) => [x.getAttribute("href"), x.target, x.rel]),
      ),
      [
        ["#", "", ""],
        ["https://example.com/spec", "_blank", "noopener noreferrer"],
      ],
    );
    await links.first().click();
    await reached("1");
    await at(3).locator(".pdf-text").waitFor();
    assert.ok((await colored(3, [0, 160, 0])) > 5000, "JPEG 2000");
    await button("Go back", reader).click();
    await reached("i");
    await button("Go back", reader).waitFor({ state: "detached" });

    // The panel
    await button("Panel", reader).click();
    const panel = reader.getByRole("complementary", { name: "Document" });
    const tab = (name) => panel.getByRole("tab", { name }).click();
    await panel.locator(".pdf-thumb canvas").nth(3).waitFor();
    assert.equal(await panel.locator("[aria-current=page]").count(), 1);
    if (shots) await page.screenshot({ path: join(shots, "pdf-panel.png") });
    await panel.getByRole("button", { name: "Page 4" }).click();
    await reached("2");
    await tab("Contents");
    await button("Last part", panel).waitFor();
    if (!(await button("Deep inside", panel).count()))
      await panel.locator(".pdf-fold").click();
    await button("Deep inside", panel).click();
    await reached("1");
    await tab("Layers");
    await panel.getByLabel("Pipes").check();
    await number.fill("i");
    await number.press("Enter");
    await reached("i");
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".pdf-page canvas");
      const { data } = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < data.length; i += 4)
        if (data[i] < 8 && data[i + 1] < 8 && data[i + 2] > 247) return true;
      return false;
    });
    await tab("Files");
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      panel.getByRole("button", { name: "notes.txt" }).click(),
    ]);
    assert.equal(file.suggestedFilename(), "notes.txt");
    assert.equal(readFileSync(await file.path(), "utf8"), "Hello from inside");
    await tab("Properties");
    for (const value of ["Dane tekstowe", "Ada Example", "210 × 297 mm"])
      await panel.getByText(value, { exact: true }).waitFor();
    await panel.getByText("Sep 14, 2024").waitFor();
    await button("Panel", reader).click();

    // Search, also across lines and without accents.
    const places = reader.locator(".pdf-pages");
    await places.press("ControlOrMeta+f");
    const query = reader.getByRole("searchbox");
    const says = (text) =>
      reader.getByRole("status").getByText(text, { exact: true }).waitFor();
    const marked = () =>
      page.evaluate(() =>
        ["pdf-found", "pdf-now"].map((x) =>
          [...(CSS.highlights.get(x) ?? [])].map(String),
        ),
      );
    await query.fill("page");
    await says("1 of 5 results");
    await query.press("Enter");
    await says("2 of 5 results");
    assert.deepEqual((await marked())[1], ["page"]);
    // After a pause the pages are as sharp as the screen.
    await page.waitForFunction(() => {
      const { width, offsetWidth } = document.querySelector(".pdf-page canvas");
      return Math.abs(width - offsetWidth * devicePixelRatio) < 2;
    });
    if (shots) await page.screenshot({ path: join(shots, "pdf-search.png") });
    await query.press("Shift+Enter");
    await query.press("Shift+Enter");
    await says("5 of 5 results");
    await reached("2");
    await reader.getByLabel("Same case").check();
    await says("5 of 5 results").catch(() => {});
    await query.fill("PAGE");
    await says("1 of 1 results");
    await reader.getByLabel("Same case").uncheck();
    await query.fill("example in");
    await says("1 of 1 results");
    await reached("ii");
    await query.fill("nowhere");
    await says("Nothing found");
    assert.deepEqual(await marked(), [[], []]);
    await query.press("Escape");
    await query.waitFor({ state: "detached" });

    // Beside each other, turned, and larger than one picture can be.
    const box = (n) => at(n).boundingBox();
    const sides = reader.getByRole("combobox", {
      name: "Pages beside each other",
    });
    await sides.selectOption("two");
    let [a, b, c] = [await box(1), await box(2), await box(3)];
    assert.ok(Math.abs(a.y - b.y) < 2 && b.x > a.x + a.width && c.y > a.y + 50);
    await sides.selectOption("cover");
    [a, b, c] = [await box(1), await box(2), await box(3)];
    assert.ok(Math.abs(b.y - c.y) < 2 && b.y > a.y + 50);
    if (shots) await page.screenshot({ path: join(shots, "pdf-spread.png") });
    await sides.selectOption("one");
    await zoom.selectOption("whole");
    await places.press("Home");
    a = await box(1);
    assert.ok(a.height > a.width);
    await button("Turn the pages", reader).click();
    b = await box(1);
    assert.ok(b.width > b.height, "turned");
    await at(1).locator("[data-main-rotation='90']").waitFor();
    // The words still lie on their picture: the first line is at the right.
    const word = await at(1).getByText("Cover page").boundingBox();
    assert.ok(word.height > word.width);
    assert.ok(word.x > b.x + b.width * 0.75, "words are turned too");
    await places.press("Shift+R");
    await page.waitForFunction(
      () => !document.querySelector("[data-main-rotation='90']"),
    );
    await zoom.selectOption("8");
    await reader.locator(".pdf-detail").waitFor();
    // The wheel zooms where the pointer is.
    const view = await places.boundingBox();
    await page.mouse.move(view.x + 200, view.y + 200);
    const inside = async () => {
      const now = await box(1);
      return (view.x + 200 - now.x) / now.width;
    };
    const spot = await inside();
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 50);
    await page.keyboard.up("Control");
    await page.waitForFunction(
      () => !document.querySelector("lit-pdf select").value,
    );
    assert.ok(Math.abs((await inside()) - spot) < 0.01, "zoomed elsewhere");
    await zoom.selectOption("wide");

    // The whole screen, and paper.
    await button("Present", reader).click();
    const show = page.locator("lit-pdf-slides");
    await show.locator("canvas").waitFor();
    await page.keyboard.press("ArrowRight");
    await show.getByText("2 / 4").waitFor();
    await show.locator(".pdf-slides").click({ position: { x: 700, y: 300 } });
    await show.getByText("3 / 4").waitFor();
    if (shots) await page.screenshot({ path: join(shots, "pdf-show.png") });
    await page.keyboard.press("Escape");
    await show.waitFor({ state: "detached" });
    await reached("1");
    await page.evaluate(() => {
      window.print = () => {
        window.printed = [...document.querySelectorAll(".pdf-print img")].map(
          (x) => [x.naturalWidth, x.naturalHeight],
        );
      };
    });
    await button("Print", reader).click();
    await page.waitForFunction(() => window.printed);
    const printed = await page.evaluate(() => window.printed);
    assert.deepEqual(
      printed.map(([w, h]) => w > h),
      [false, false, true, true],
    );
    // One sheet for each page, as large as the page is.
    const heights = page.locator(".pdf-print img");
    await page.emulateMedia({ media: "print" });
    assert.deepEqual(
      await heights.evaluateAll((all) =>
        all.map((x) => [x.offsetWidth, x.offsetHeight].map(Math.round)),
      ),
      [
        [793, 1122],
        [793, 1122],
        [1123, 792],
        [1123, 792],
      ],
    );
    await page.emulateMedia({ media: null });
    const paper = await page.pdf({ preferCSSPageSize: true });
    if (shots) writeFileSync(join(shots, "printed.pdf"), paper);
    assert.equal(paper.toString("latin1").match(/\/Type \/Page\b/g).length, 4);
    // The browser says when it is done, and nothing is left.
    assert.equal(await page.locator(".pdf-print").count(), 0);
    // A phone
    await page.setViewportSize({ width: 375, height: 700 });
    await button("Panel", reader).click();
    await button("Search", reader).click();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "The reader is too wide",
    );
    if (shots) await reader.screenshot({ path: join(shots, "pdf-phone.png") });
    await page.setViewportSize({ width: 1280, height: 900 });
    await back();

    // Dragging over lines chooses what is between, not the whole page.
    await open("0012 Real");
    const first = at(1).getByText("Dane tekstowe są trudne!");
    await first.waitFor();
    const [from, to] = [
      await first.boundingBox(),
      await at(1).getByText("Zażółć gęślą jaźń").boundingBox(),
    ];
    await page.mouse.move(from.x + 1, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 90, from.y + from.height + 8, { steps: 4 });
    await page.mouse.move(to.x + to.width - 1, to.y + to.height / 2, {
      steps: 6,
    });
    await page.mouse.move(to.x + to.width + 90, to.y + to.height + 4, {
      steps: 4,
    });
    const chosen = await page.evaluate(() =>
      getSelection().toString().replace(/\s+/g, " ").trim(),
    );
    await page.mouse.up();
    assert.equal(chosen, "Dane tekstowe są trudne! Zażółć gęślą jaźń");
    if (shots) await page.screenshot({ path: join(shots, "pdf-real.png") });
    await back();
  }

  // The same chips for all assets.
  await page.getByRole("button", { name: /^View assets/ }).click();
  const library = page.locator("lit-library");
  const kinds = library.getByRole("group", { name: "Kinds of assets" });
  await kinds.getByRole("button", { name: "Diagrams · 1" }).click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll("lit-library .asset-grid .asset-card")
        .length === 1,
  );
  await kinds.getByRole("button", { name: "Decisions · 6" }).click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll("lit-library .asset-grid .asset-card")
        .length === 7,
  );
  if (shots) await page.screenshot({ path: join(shots, "asset-chips.png") });
  assert.deepEqual(errors, []);
  console.log("Documents passed");
} finally {
  await browser.close();
  await endAll();
  rmSync(home, { recursive: true, force: true });
}
