// Documents on the board: placing, turning, reading, presenting and saving.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { pdf, richPdf } from "./pdf-files.mjs";
import { endAll, project, start } from "./server.mjs";

const home = mkdtempSync(join(tmpdir(), "lit-board-documents-"));
const password = randomUUID();
const shots = process.env.SMOKE_SHOTS;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const server = await start(home, 4373);
  const admin = server.client();
  await admin.post("/account/setup", { token: server.setup, password });
  await admin.signIn("admin@literalo.invalid", password);
  const app = project("Atlas");
  assert.equal(await admin.save(app), "saved");

  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => {
    if (!/^(blob:|data:|http:\/\/localhost:4373\/)/.test(request.url()))
      errors.push("request " + request.url());
  });
  await page.goto(server.origin + "/projects/" + app.id + "/assets");
  await page.getByLabel("Email *").fill("admin@literalo.invalid");
  await page.getByLabel("Password *").fill(password);
  await page.keyboard.press("Enter");
  const button = (name, scope = page) =>
    scope.getByRole("button", { name, exact: true });
  await button("Add illustration").waitFor();
  errors.length = 0;
  await button("Add illustration").click();
  const designer = page.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  await canvas.waitFor();
  const shot = (name) =>
    shots && page.screenshot({ path: join(shots, name + ".png") });
  /** The board as it is kept for a reload. */
  const until = async (what, fits) => {
    let pieces;
    for (let i = 0; i < 80; i++) {
      pieces = await page.evaluate(() => {
        const key = Object.keys(sessionStorage).find((x) =>
          x.startsWith("literalo-drawing-"),
        );
        return key ? JSON.parse(sessionStorage.getItem(key)).pieces : [];
      });
      if (fits(pieces)) return pieces;
      await page.waitForTimeout(100);
    }
    assert.fail(what + ": " + JSON.stringify(pieces).slice(0, 1500));
  };
  /** How many dark and red points the board shows around a place. */
  const inked = (box) =>
    canvas.evaluate((top, box) => {
      const base = top.parentElement.querySelector("canvas");
      const by = base.width / base.clientWidth;
      const { data } = base
        .getContext("2d")
        .getImageData(
          ...[box.x, box.y, box.width, box.height].map((x) =>
            Math.round(x * by),
          ),
        );
      let [dark, red] = [0, 0];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] && data[i] < 90 && data[i + 1] < 90) dark++;
        if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] < 60) red++;
      }
      return { dark, red };
    }, box);
  const whole = { x: 70, y: 70, width: 1000, height: 760 };

  // Added like a picture, and stored as an asset.
  const tools = designer.getByRole("toolbar", { name: "Tools" });
  await button("Images and PDF", tools).click();
  const files = (list) =>
    designer.getByLabel("Files", { exact: true }).setInputFiles(
      list.map(([name, content]) => ({
        name,
        mimeType: "",
        buffer: Buffer.from(content),
      })),
    );
  await files([["Rich.pdf", richPdf()]]);
  const [doc] = await until("added", (all) => all.length === 1);
  assert.deepEqual(
    [doc.type, doc.page, doc.pages, doc.width, doc.height],
    ["pdf", 1, 4, 509, 720],
  );
  const drawn = async (fits) => {
    let found;
    for (let i = 0; i < 60; i++) {
      found = await inked(whole);
      if (fits(found)) return found;
      await page.waitForTimeout(100);
    }
    assert.fail("not drawn: " + JSON.stringify(found));
  };
  await drawn(({ red }) => red > 500);
  const list = designer.getByRole("region", { name: "Images and PDF" });
  await button("Rich", list).waitFor();
  await button("Images and PDF", tools).click();
  await shot("board-pdf");

  // The toolbar turns pages. Fast clicks all count.
  const bar = designer.getByRole("toolbar", { name: "Selection" });
  const field = bar.getByLabel("Page of the document");
  assert.equal(await field.inputValue(), "1");
  assert.equal(await button("Page before", bar).isDisabled(), true);
  await bar.getByText("Rich", { exact: true }).waitFor();
  await button("Page after", bar).click({ clickCount: 2 });
  const [wide] = await until("turned", ([x]) => x.page === 3);
  // It stays as wide as it was.
  assert.deepEqual([wide.width, wide.height], [509, 360]);
  await drawn(({ red }) => red === 0);
  await field.fill("99");
  await field.press("Enter");
  assert.equal(await field.inputValue(), "3");
  await field.fill("2");
  await field.press("Enter");
  await until("typed", ([x]) => x.page === 2);
  await button("Table of contents", bar).click();
  const contents = bar.getByRole("navigation", { name: "Table of contents" });
  await contents.getByRole("button").first().waitFor();
  await shot("board-pdf-contents");
  await contents.locator(".pdf-entry").first().click();
  await until("contents", ([x]) => x.page !== 2);
  await canvas.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await until("undone", ([x]) => x.page === 2);

  // The whole reader, and the way back with a page.
  const { x, y } = await canvas.boundingBox();
  const middle = { x: x + 715, y: y + 440 };
  await page.mouse.dblclick(middle.x, middle.y);
  const reader = designer.getByRole("dialog", { name: "Rich" });
  await reader
    .getByRole("region", { name: "Page 2", exact: true })
    .getByText("These words go on")
    .waitFor();
  await shot("board-pdf-reader");
  await reader.getByLabel("Page", { exact: true }).fill("i");
  await page.keyboard.press("Enter");
  await button("Show page 1 on the board", reader).click();
  await reader.waitFor({ state: "detached" });
  await until("shown", ([x]) => x.page === 1);

  // Presented on the whole screen, which changes nothing on the board.
  await button("Present the document", bar).click();
  const slides = page.locator("lit-pdf-slides");
  await slides.locator("canvas").waitFor();
  await page.keyboard.press("ArrowRight");
  await slides.getByText("2 / 4").waitFor();
  await button("Close", slides).click();
  await slides.waitFor({ state: "detached" });

  // All pages, or some of them, as objects of their own.
  await button("Extract pages", bar).click();
  const range = bar.getByLabel("Pages to lay on the board");
  await range.fill("9");
  await bar.getByRole("button", { name: "Extract pages" }).last().click();
  await bar.getByText("Enter pages from 1 to 4.").waitFor();
  await range.fill("2-3, 4");
  await range.press("Enter");
  const laid = await until("laid", (all) => all.length === 4);
  assert.deepEqual(
    laid.map((x) => x.page),
    [1, 2, 3, 4],
  );
  assert.ok(laid.slice(1).every((x) => x.x > doc.x + doc.width));
  assert.equal(new Set(laid.map((x) => x.asset)).size, 1);
  await designer.getByText("Pages on the board: 3").waitFor();
  await page.waitForTimeout(600);
  await shot("board-pdf-pages");

  // A locked one is not turned, but can be read.
  await canvas.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("PageDown");
  await field.waitFor();
  await button("Lock", bar).click();
  await bar.getByText("Page 1 of 4").waitFor();
  assert.equal(await field.count(), 0);
  await button("Read", bar).click();
  await reader.waitFor();
  assert.equal(
    await reader.getByRole("button", { name: /on the board/ }).count(),
    0,
  );
  await button("Close", reader).click();
  await button("Unlock", bar).click();

  // What cannot be shown is told.
  await button("Images and PDF", tools).click();
  await files([["Locked.pdf", pdf(["Secret"], { password: "open me" })]]);
  await designer
    .locator(".board-options")
    .getByText("PDF files with a password only open in the assets")
    .waitFor();

  await designer.getByLabel("Name", { exact: true }).fill("Talk");
  await button("Save illustration").click();
  await page.getByText("Saved Talk.").waitFor();
  const card = (name) =>
    page.locator(".asset-card").filter({ hasText: name }).first();
  const svg = await card("Talk")
    .locator("img")
    .evaluate(async (img) => {
      await img.decode();
      return (await fetch(img.src)).text();
    });
  assert.equal(svg.match(/<image id="picture-[0-9a-f-]{36}-\d+"/g).length, 4);
  assert.equal(svg.match(/<use /g).length, 4);
  assert.doesNotMatch(svg, /href="(?!#|data:)/);

  // Without its asset, the saved pictures of the pages are shown.
  await card("Rich").click();
  await button("Delete asset…").click();
  await button("Delete asset").click();
  await page.getByText("Deleted Rich.").waitFor();
  await card("Talk").click();
  await button("Edit drawing").click();
  await canvas.waitFor();
  await drawn(({ red, dark }) => red > 50 && dark > 100);
  await canvas.focus();
  await page.keyboard.press("PageDown");
  await bar.getByText("The file is gone.").waitFor();
  assert.equal(await button("Read", bar).count(), 0);
  await shot("board-pdf-gone");
  await page.keyboard.press("ArrowUp");
  await button("Save illustration").click();
  await button("Edit drawing").waitFor();
  assert.deepEqual(errors, []);
  console.log("Documents on the board passed");
} finally {
  await browser.close();
  await endAll();
  rmSync(home, { recursive: true, force: true });
}
