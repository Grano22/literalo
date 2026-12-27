// Decision records, PDF, Markdown and the filters in the browser.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { endAll, project, start } from "./server.mjs";

const home = mkdtempSync(join(tmpdir(), "lit-documents-"));
const password = randomUUID();
const shots = process.env.SMOKE_SHOTS;
/** A PDF with a line on each page, and a script that must not run. */
function pdf(lines, { locked = false, padding = 0 } = {}) {
  const pages = lines.map((_, i) => 4 + i * 2);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R /OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >> >>",
    `<< /Type /Pages /Count ${lines.length} /Kids [${pages.map((n) => n + " 0 R").join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...lines.flatMap((line, i) => {
      const text = `BT /F1 24 Tf 60 700 Td (${line}) Tj ET`;
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${pages[i] + 1} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
        `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
      ];
    }),
    `<< /Length ${padding} >>\nstream\n${" ".repeat(padding)}\nendstream`,
    `<< /Filter /Standard /V 1 /R 2 /P -4 /O <${"ab".repeat(32)}> /U <${"cd".repeat(32)}> >>`,
  ];
  let text = "%PDF-1.4\n";
  const places = objects.map((body, i) => {
    const at = text.length;
    text += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const table = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  text += places
    .map((at) => String(at).padStart(10, "0") + " 00000 n \n")
    .join("");
  text += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${locked ? `/Encrypt ${objects.length} 0 R /ID [<00> <00>]` : ""} >>\nstartxref\n${table}\n%%EOF\n`;
  return Buffer.from(text, "latin1");
}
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
  const long = Array.from({ length: 40 }, (_, i) => "Decision text " + (i + 1));
  await add([
    [
      "0007 Tiles.md",
      "# ADR 0007\n\n**Status** · Accepted\n\n<img src=https://a.invalid/x.png onerror=alert(1)>\n\n[Spec](../specs/x.md) [Site](https://a.invalid)\n",
    ],
    // Above 2 MiB it is stored in parts.
    ["0008 Storage.pdf", pdf(long, { padding: 3 * 1024 * 1024 })],
    ["0009 Locked.pdf", pdf(["x"], { locked: true })],
    ["0010 Broken.pdf", "%PDF-1.4\nnothing"],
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
    ],
  );

  // Chips: one, several, all.
  const chips = section.getByRole("group", { name: "Kinds of diagrams" });
  const chip = (name) => chips.getByRole("button", { name });
  await chip("Decisions · 4").click();
  await section
    .getByRole("heading", { name: "Design" })
    .waitFor({ state: "detached" });
  assert.equal(
    await chip("Decisions · 4").getAttribute("aria-pressed"),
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
  await button("Zoom out", reader).click();
  assert.ok((await width()) < before);
  assert.equal(await number.inputValue(), "31");
  await button("Fit width", reader).click();
  assert.equal(await width(), before);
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
  for (const [name, message] of [
    ["0009 Locked", "locked with a password"],
    ["0010 Broken", "could not be shown"],
  ]) {
    await open(name);
    await reader.getByRole("alert").getByText(message).waitFor();
    await button("Download").waitFor();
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
  await kinds.getByRole("button", { name: "Decisions · 4" }).click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll("lit-library .asset-grid .asset-card")
        .length === 5,
  );
  if (shots) await page.screenshot({ path: join(shots, "asset-chips.png") });
  assert.deepEqual(errors, []);
  console.log("Documents passed");
} finally {
  await browser.close();
  await endAll();
  rmSync(home, { recursive: true, force: true });
}
