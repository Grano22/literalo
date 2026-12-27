// A document with 108 pages, all laid on the board: saving stays quick.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { onBoard } from "./board-page.mjs";
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage();
await p.setContent(
  Array.from(
    { length: 108 },
    (_, i) =>
      `<section style="break-after:page;height:500px;background:linear-gradient(${i * 9}deg,#fde,#8cf,#ffb)"><h1>Slide ${i + 1}</h1><p style="font-size:20px">${"Zażółć gęślą jaźń and more words here. ".repeat(18)}</p></section>`,
  ).join(""),
);
const pdf = await p.pdf({
  width: "960px",
  height: "540px",
  printBackground: true,
});
await b.close();
await onBoard(4373, async ({ page, designer, button, until }) => {
  page.setDefaultTimeout(30000);
  await button("Images and PDF", designer).click();
  await designer
    .getByLabel("Files", { exact: true })
    .setInputFiles([{ name: "Big.pdf", mimeType: "", buffer: pdf }]);
  await until("added", (all) => all.length === 1);
  await button("Images and PDF", designer).click();
  const bar = designer.getByRole("toolbar", { name: "Selection" });
  await button("Extract pages", bar).click();
  await bar.getByLabel("Pages to lay on the board").press("Enter");
  await until("laid", (all) => all.length === 109);
  await page.waitForTimeout(4000);
  await designer.getByLabel("Name", { exact: true }).fill("Big talk");
  await page.evaluate(() => {
    window.gaps = [];
    let last = performance.now();
    const f = (t) => {
      window.gaps.push(t - last);
      last = t;
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const t = Date.now();
  await button("Save illustration").click();
  await page.getByText("Saved Big talk.").waitFor();
  const took = Date.now() - t;
  const longest = await page.evaluate(() => Math.max(...window.gaps));
  console.log(`Saved 108 pages in ${took} ms, longest pause ${longest | 0} ms`);
  // Far above what is usual, for busy computers.
  assert.ok(took < 6000, `saving took ${took} ms`);
  assert.ok(longest < 500, `the page stood still for ${longest} ms`);
  const size = await page
    .locator(".asset-card")
    .filter({ hasText: "Big talk" })
    .locator("img")
    .evaluate(async (x) => (await (await fetch(x.src)).blob()).size);
  assert.ok(size <= 2 * 1024 * 1024);
});
console.log("Many pages passed");
