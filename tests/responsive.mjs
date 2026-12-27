// Opens every page at the sizes of phones, tablets and desktops. Nothing may be wider
// than the screen, cut off, or too small to touch. Pass a folder to keep pictures.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { board, nimbus, records, tickets } from "../scripts/demo.mjs";
import { endAll, start } from "./server.mjs";

const shots = process.env.SHOTS;
const sizes = [
  [320, 640],
  [390, 844],
  [740, 360],
  [768, 1024],
  [1024, 768],
  [1440, 900],
];
const home = mkdtempSync(join(tmpdir(), "lit-responsive-"));
const password = randomUUID();
const problems = new Set();
const browser = await chromium.launch({ channel: "chrome" });

/** What does not fit, as words that lead to the element. Runs in the page. */
function misfits(touch) {
  const found = [];
  const say = (what, element, more = "") => {
    const classes = [...element.classList].slice(0, 3).join(".");
    const text = (element.getAttribute("aria-label") ?? element.textContent)
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 40);
    found.push(
      `${what}: ${element.localName}${classes && "." + classes} "${text}" ${more}`,
    );
  };
  const root = document.documentElement;
  if (root.scrollWidth > innerWidth)
    found.push(`the page is ${root.scrollWidth} wide`);
  const header = document.querySelector("lit-app > header")?.offsetHeight ?? 0;
  if (header > (innerHeight < 500 ? 80 : 110))
    found.push(`the header is ${header} high`);
  const rail = document.querySelector(".board-tools");
  if (rail && rail.offsetHeight < 200)
    found.push(`the tools are only ${rail.offsetHeight} high`);
  const open = [...document.querySelectorAll("dialog[open]")].at(-1);
  for (const element of (open ?? document.body).querySelectorAll("*")) {
    if (
      !element.checkVisibility({
        visibilityProperty: true,
        opacityProperty: true,
      })
    )
      continue;
    if (element.closest("svg") && element.localName !== "svg") continue;
    if (element.closest(".sr-only, [role=application], option")) continue;
    const box = element.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    // What scrolls or is cut on purpose has a parent that says so.
    let parent = element.parentElement;
    let held = false;
    for (; parent && parent !== document.body; parent = parent.parentElement)
      if (getComputedStyle(parent).overflowX !== "visible") held = true;
    if (!held && (box.right > innerWidth + 1 || box.left < -1))
      say(
        "outside",
        element,
        `${Math.round(box.left)}–${Math.round(box.right)}`,
      );
    const style = getComputedStyle(element);
    if (
      element.matches("button, summary, .badge") &&
      element.scrollWidth > element.clientWidth + 1 &&
      style.textOverflow !== "ellipsis"
    )
      say("cut", element);
    if (
      touch &&
      element.matches("button, select, input, a[href], summary, textarea") &&
      style.display !== "inline" &&
      (box.width < 24 || box.height < 24) &&
      !element.closest("label")
    )
      say(
        "small",
        element,
        `${Math.round(box.width)}×${Math.round(box.height)}`,
      );
  }
  return found;
}

try {
  const server = await start(home, 4372);
  const at = "/projects/" + nimbus.id;
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const check = async (name, ready) => {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await ready?.();
      await page.waitForTimeout(120);
      for (const problem of await page.evaluate(misfits, width < 1000))
        problems.add(`${name} at ${width}: ${problem}`);
      if (shots)
        await page.screenshot({ path: join(shots, `${name}-${width}.png`) });
    }
  };
  await page.goto(server.origin + "/#setup=" + server.setup);
  await page.locator("input[type=password]").first().waitFor();
  await check("setup");
  const admin = server.client();
  await admin.post("/account/setup", { token: server.setup, password });
  await admin.signIn("admin@literalo.invalid", password);
  for (const item of records) assert.equal(await admin.save(item), "saved");
  await page.goto(server.origin);
  await page.reload();
  await page.getByLabel("Email *").waitFor();
  await check("sign-in");
  await page.getByLabel("Email *").fill("admin@literalo.invalid");
  await page.getByLabel("Password *").fill(password);
  await page.keyboard.press("Enter");
  await page.getByText("Nimbus").first().waitFor();
  const one = (kind) => records.find((item) => item.kind === kind).id;
  for (const [name, path] of [
    ["projects", "/projects"],
    ["portfolio", at],
    ["features", at + "/features"],
    ["feature", at + "/features/" + one("Feature")],
    ["tickets", at + "/tickets"],
    ["ticket", at + "/tickets/" + tickets[4].id],
    ["discussions", at + "/discussions"],
    ["discussion", at + "/discussions/" + one("Discussion")],
    ["assets", at + "/assets"],
    ["board", at + "/assets/new"],
  ]) {
    await page.goto(server.origin + path);
    await page.locator("main h1, lit-designer").first().waitFor();
    await check(name);
  }
  // The menu of small screens scrolls to the page that is open.
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto(server.origin + at + "/discussions");
    const tab = page.locator("header nav [aria-current]");
    await tab.waitFor();
    await page.waitForTimeout(100);
    const box = await tab.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width, "the menu shows it");
  }
  await page.goto(server.origin + at + "/tickets");
  await page.getByRole("button", { name: "List view" }).click();
  await check("ticket-list");
  for (const [name, path] of [
    ["new-project", "/projects"],
    ["new-feature", at + "/features"],
    ["new-ticket", at + "/tickets"],
    ["new-discussion", at + "/discussions"],
  ]) {
    await page.goto(server.origin + path);
    await page.locator(".create-button").click();
    await page.locator("dialog[open]").waitFor();
    await check(name);
  }
  await page.goto(server.origin + "/settings");
  const tabs = page.getByRole("tab");
  await tabs.first().waitFor();
  for (let i = 0; i < (await tabs.count()); i++) {
    await tabs.nth(i).click();
    await check("settings-" + i);
  }
} finally {
  await browser.close();
  await endAll();
  rmSync(home, { recursive: true, force: true });
}
if (problems.size) console.error([...problems].join("\n"));
assert.equal(problems.size, 0, `${problems.size} things do not fit`);
console.log("Every page fits every screen");
