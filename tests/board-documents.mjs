// Documents on the board: placing, turning, reading, presenting and saving.
import assert from "node:assert/strict";
import { onBoard } from "./board-page.mjs";
import { pdf, richPdf } from "./pdf-files.mjs";

await onBoard(4373, async ({ page, designer, canvas, ...board }) => {
  const { button, shot, until, inked } = board;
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

  // A locked one asks for its password. Without it nothing is placed.
  await button("Images and PDF", tools).click();
  const locked = pdf(["Secret", "Second"], { password: "open me" });
  await files([["Locked.pdf", locked]]);
  const ask = page.getByRole("dialog", { name: "Locked" });
  const secret = ask.getByLabel("This PDF is locked. Enter its password.");
  await secret.waitFor();
  assert.ok(await secret.evaluate((x) => x === document.activeElement));
  await shot("board-pdf-password");
  await button("Cancel", ask).click();
  await designer
    .locator(".board-options")
    .getByText("its password is missing")
    .waitFor();
  assert.equal((await until("kept", (x) => x.length)).length, 4);
  await button("Locked", list).click();
  await secret.fill("wrong");
  await secret.press("Enter");
  await ask.getByText("This password does not open it.").waitFor();
  await secret.fill("open me");
  await secret.press("Enter");
  await ask.waitFor({ state: "detached" });
  const five = await until("unlocked", (x) => x.length === 5);
  const own = five.find((x) => x.asset !== doc.asset);
  assert.equal(own.pages, 2);
  await bar.getByText("Locked", { exact: true }).waitFor();
  await button("Page after", bar).click();
  await until("turned", (all) =>
    all.some((x) => x.id === own.id && x.page === 2),
  );
  assert.equal(await button("Enter password", bar).count(), 0);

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
  assert.equal(svg.match(/<image id="picture-[0-9a-f-]{36}-\d+"/g).length, 5);
  // The protected page is not in the file, only a lock: grey and nothing dark.
  const dark = await page.evaluate(
    async ([svg, key]) => {
      const [, href] = svg.match(
        RegExp(`id="picture-${key}"[^>]*? href="([^"]+)"`),
      );
      const image = new Image();
      image.src = href;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      return data.filter((x, i) => i % 4 === 0 && x < 60).length;
    },
    [svg, own.asset + "-2"],
  );
  assert.equal(dark, 0);
  assert.doesNotMatch(svg, /open me/);
  assert.equal(svg.match(/<use /g).length, 5);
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

  // After a reload the password is gone, and a lock takes the place of the page.
  await page.reload();
  await button("Edit drawing").click();
  await canvas.waitFor();
  const enter = button("Enter password", bar);
  for (let i = 0; i < 6 && !(await enter.count()); i++) {
    await canvas.focus();
    await page.keyboard.press("PageDown");
    await page.waitForTimeout(300);
  }
  await bar.getByText("Page 2 of 2").waitFor();
  assert.equal(await button("Read", bar).count(), 0);
  await shot("board-pdf-locked");
  await enter.click();
  await secret.fill("open me");
  await secret.press("Enter");
  await button("Read", bar).waitFor();
  assert.equal(await field.inputValue(), "2");
  await page.waitForTimeout(500);
  await shot("board-pdf-unlocked");

  // A presentation asks for it as well.
  await page.reload();
  await button("Present").click();
  await secret.fill("open me");
  await secret.press("Enter");
  await ask.waitFor({ state: "detached" });
  const show = designer.getByRole("group", { name: "Presentation" });
  await show.getByText(/^1 \//).waitFor();
  await button("Close", show).click();
  await button("Edit drawing").waitFor();
});
console.log("Documents on the board passed");
