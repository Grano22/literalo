// A new board in the browser, for tests of what can be done there.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { endAll, project, start } from "./server.mjs";

export async function onBoard(port, run) {
  const home = mkdtempSync(join(tmpdir(), "lit-board-"));
  const password = randomUUID();
  const shots = process.env.SMOKE_SHOTS;
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const server = await start(home, port);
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
      const own = RegExp(`^(blob:|data:|http://localhost:${port}/)`);
      if (!own.test(request.url())) errors.push("request " + request.url());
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
        const place = [box.x, box.y, box.width, box.height];
        const { data } = base
          .getContext("2d")
          .getImageData(...place.map((x) => Math.round(x * by)));
        let [dark, red] = [0, 0];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] && data[i] < 90 && data[i + 1] < 90) dark++;
          if (data[i] > 200 && data[i + 1] < 60 && data[i + 2] < 60) red++;
        }
        return { dark, red };
      }, box);
    await run({ page, designer, canvas, button, shot, until, inked });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await endAll();
    rmSync(home, { recursive: true, force: true });
  }
}
