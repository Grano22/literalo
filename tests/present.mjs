// Presenting a board: frames, objects, the order, and from the asset.
import assert from "node:assert/strict";
import { onBoard } from "./board-page.mjs";

const note = (id, x, y, text, fill = "#fff1a1") => ({
  ...{ id, z: id, x, y, width: 160, height: 160 },
  ...{ type: "note", fill, text },
});
const frame = (id, x, y, text) => ({
  ...{ type: "frame", id, z: id, x, y, width: 800, height: 450, text },
});
const pieces = [
  frame(1, 0, 0, "Start"),
  frame(2, 1000, 0, "Middle"),
  frame(3, 0, 600, "End"),
  note(4, 60, 60, "One"),
  note(5, 400, 60, "Two"),
  note(6, 1100, 60, "Red", "#ff0000"),
  note(7, 60, 660, "Last"),
  // Partly outside of its frame, where nobody may see it.
  note(8, 700, 200, "Edge", "#ff0000"),
];
await onBoard(4372, async ({ page, designer, canvas, ...board }) => {
  const { button, shot, until, inked } = board;
  await canvas.focus();
  await page.evaluate((pieces) => {
    const data = new DataTransfer();
    data.setData("application/x-literalo", JSON.stringify(pieces));
    document.activeElement.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
    );
  }, pieces);
  await until("pasted", (all) => all.length === 8);
  await page.keyboard.press("Escape");
  const show = designer.getByRole("group", { name: "Presentation" });
  const at = (text) => show.getByText(text, { exact: true }).waitFor();
  const present = button("Present", designer);
  const zoom = () => designer.locator(".board-zoom").innerText();
  const before = await zoom();

  // Frames come first. Their order is changed, and one is left out.
  await present.click();
  const panel = designer.locator("lit-present-panel");
  assert.equal(await panel.getByLabel("Frames, like slides").isChecked(), true);
  const names = () => panel.locator("ol li").allInnerTexts();
  const list = async () =>
    (await names()).map((x) => x.match(/Start|Middle|End/)[0]);
  assert.deepEqual(await list(), ["Start", "Middle", "End"]);
  await button("Show “End” earlier", panel).click();
  await until("ordered", (all) => all.some((x) => x.slide === 1));
  assert.deepEqual(await list(), ["Start", "End", "Middle"]);
  await panel.getByLabel("End", { exact: true }).uncheck();
  await until("skipped", (all) => all.some((x) => x.skip));
  await shot("present-panel");
  await button("Start presentation", panel).click();
  await at("1 / 2");
  await at("Start");
  assert.equal(
    await page.evaluate(
      () => document.fullscreenElement?.localName ?? "window",
    ),
    "lit-designer",
  );
  await page.waitForTimeout(300);
  await shot("present-frame");
  // The slide fills the height or the width, and hides what sticks out.
  const { width, height } = page.viewportSize();
  const high = (width * 450) / 800;
  assert.ok(high <= height);
  const beside = await inked({ x: 0, y: 0, width, height: 30 });
  assert.equal(beside.dark + beside.red, 0);
  assert.ok((await inked({ x: 0, y: 0, width, height })).red > 1000);
  await canvas.press("ArrowRight");
  await at("2 / 2");
  await at("Middle");
  await canvas.press("Home");
  await at("1 / 2");
  // A click goes on, at the left it goes back.
  await page.mouse.click(1000, 300);
  await at("2 / 2");
  await page.mouse.click(100, 300);
  await at("1 / 2");
  await button("Steps", show).click();
  const steps = show.getByRole("list", { name: "Steps" });
  await steps.getByRole("button", { name: "2. Middle" }).click();
  await at("2 / 2");
  await canvas.press("Escape");
  await steps.waitFor({ state: "detached" });
  await canvas.press("Escape");
  await show.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => !document.fullscreenElement), true);
  await page.waitForFunction(
    (before) =>
      document.querySelector("lit-designer .board-zoom").innerText === before,
    before,
  );

  // One by one, from the frame that is selected.
  await canvas.focus();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("PageDown");
    if (await designer.getByText(/^Start · /).count()) break;
  }
  await designer.getByText(/^Start · /).waitFor();
  const bar = designer.getByRole("toolbar", { name: "Selection" });
  await button("Present", designer.locator(".board-bar")).click();
  await panel.getByLabel("Show what is in a frame one by one").check();
  await button("Start presentation", panel).click();
  // Three objects in the first frame, one in the second.
  await at("1 / 4");
  const slide = { x: 0, y: 0, width, height };
  await page.waitForTimeout(200);
  assert.equal((await inked(slide)).red, 0);
  await canvas.press("ArrowRight");
  await at("2 / 4");
  await canvas.press("ArrowRight");
  await at("3 / 4");
  await page.waitForTimeout(200);
  assert.ok((await inked(slide)).red > 1000);
  await button("Close", show).click();
  await show.waitFor({ state: "detached" });

  // Only what is in the frame, object by object.
  await button("Present", designer.locator(".board-bar")).click();
  await panel.getByLabel("Only what is in “Start”").check();
  await button("Start presentation", panel).click();
  await at("1 / 6");
  await at("Everything");
  await canvas.press("ArrowRight");
  await canvas.press("ArrowRight");
  await at("3 / 6");
  await page.waitForTimeout(600);
  await shot("present-object");
  // The others fade, so nothing red is left.
  assert.equal((await inked(slide)).red, 0);
  await canvas.press("End");
  await at("6 / 6");
  await canvas.press("ArrowRight");
  await show.waitFor({ state: "detached" });

  // From the frame itself, also when it is left out otherwise.
  await designer.getByRole("button", { name: "Frame", exact: true }).click();
  await designer
    .getByRole("region", { name: "Frame" })
    .getByRole("button", { name: "End", exact: true })
    .click();
  await button("Present", bar).click();
  await at("4 / 5");
  await at("End");
  await button("Close", show).click();

  // Everything on the board.
  await canvas.focus();
  await page.keyboard.press("Escape");
  await present.click();
  await panel.getByLabel("All objects, one after another").check();
  await button("Start presentation", panel).click();
  await at("1 / 10");
  await canvas.press("Escape");
  await show.waitFor({ state: "detached" });
  assert.equal((await until("kept", (x) => x.length === 8)).length, 8);

  // The order is saved, and the asset is presented without opening it.
  await designer.getByLabel("Name", { exact: true }).fill("Talk");
  await button("Save illustration").click();
  await page.getByText("Saved Talk.").waitFor();
  await page.locator(".asset-card").filter({ hasText: "Talk" }).click();
  await button("Present").click();
  await at("1 / 2");
  await at("Start");
  await canvas.press("ArrowRight");
  await at("Middle");
  await page.waitForTimeout(300);
  await shot("present-asset");
  await canvas.press("Escape");
  await designer.waitFor({ state: "detached" });
  await button("Edit drawing").waitFor();

  // People who want less motion see the next step at once.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button("Edit drawing").click();
  await canvas.waitFor();
  await canvas.focus();
  await present.click();
  await panel.getByLabel("All objects, one after another").check();
  await button("Start presentation", panel).click();
  await at("1 / 10");
  /** Every zoom that is shown while the view goes to the next step. */
  const zooms = async (step) => {
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      const label = document.querySelector("lit-designer .board-zoom");
      window.zooms = new Set([label.innerText]);
      const look = () => {
        window.zooms.add(label.innerText);
        requestAnimationFrame(look);
      };
      look();
    });
    await canvas.press("ArrowRight");
    await at(step);
    await page.waitForTimeout(700);
    return page.evaluate(() => window.zooms.size);
  };
  assert.equal(await zooms("2 / 10"), 2);
  // Others see how the view moves there.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.ok((await zooms("3 / 10")) > 2);
  await canvas.press("Escape");
});
console.log("Presenting boards passed");
