// Fails when a step on a large board keeps the page busy for longer than it
// may. Run it after `npm run build`, with an executable as an optional argument.
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { endAll, project, start } from "./server.mjs";

const home = mkdtempSync(join(tmpdir(), "literalo-speed-"));
const browser = await chromium.launch({ channel: "chrome" });
/** 1 + 40 + 400 + 3600 topics. */
const lines = ["Big"];
for (let a = 0; a < 40; a++) {
  lines.push("\tBranch " + a);
  for (let b = 0; b < 10; b++) {
    lines.push(`\t\tPart ${b} of ${a}`);
    for (let c = 0; c < 9; c++) lines.push("\t\t\tLeaf number " + c);
  }
}
/** Nothing may keep the page busy for longer at once. */
const longest = 60;
const results = [];
try {
  const server = await start(home, 4394);
  const { origin } = server;
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const password = randomUUID();
  const post = (path, data) =>
    context.request.post(origin + path, { data, headers: { origin } });
  await post("/account/setup", { token: server.setup, password });
  const email = "admin@literalo.invalid";
  await post("/api/auth/sign-in/email", { email, password });
  const atlas = project("Atlas");
  await post("/rpc/save", { json: { key: randomUUID(), item: atlas } });

  const p = await context.newPage();
  p.setDefaultTimeout(10_000);
  p.on("pageerror", console.error);
  await p.goto(origin + "/projects/" + atlas.id + "/assets");
  const button = (name) => p.getByRole("button", { name, exact: true });
  const canvas = p.getByRole("application", { name: "Drawing area" });
  const panel = p.getByRole("region", { name: "Mind map" });
  const inPanel = (name) => panel.getByRole("button", { name, exact: true });
  const outline = inPanel("Outline");
  await button("Add illustration").waitFor();
  // A message that is sent again as soon as it arrives finds out how long the
  // page did nothing else. The same work everywhere tells how fast this
  // computer is, so slower ones get more time.
  const slowness = await p.evaluate(() => {
    const { port1, port2 } = new MessageChannel();
    let last = performance.now();
    window.longest = 0;
    port2.onmessage = () => {
      const now = performance.now();
      window.longest = Math.max(window.longest, now - last);
      last = now;
      if (window.measured) port1.postMessage(0);
    };
    window.measure = (on) => {
      window.measured = on;
      if (!on) return window.longest;
      window.longest = 0;
      last = performance.now();
      port1.postMessage(0);
    };
    const times = Array.from({ length: 9 }, () => {
      const start = performance.now();
      const words = new Map();
      for (let i = 0; i < 60_000; i++) words.set("w" + (i % 7000), i);
      return performance.now() - start;
    });
    return times.sort((a, b) => a - b)[4] / 5;
  });
  const factor = Math.max(1, slowness);
  const painted = () =>
    p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
  // Counts the time of the processor, not the time spent waiting for the screen.
  const cdp = await context.newCDPSession(p);
  await cdp.send("Performance.enable", { timeDomain: "threadTicks" });
  const worked = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    return metrics.find((x) => x.name === "TaskDuration").value * 1000;
  };
  /**
   * Runs a step several times, because a computer has other work too. The limit
   * is the work for one of its `count` actions. Steps that run `once` wait for
   * files or the server, so there only the longest
   * block counts, and their limit is `longest`.
   */
  const step = async (
    name,
    limit,
    run,
    { done = painted, once = false, count = 1 } = {},
  ) => {
    let work = Infinity;
    for (let i = 0; i < 3 && !once; i++) {
      const before = await worked();
      await run(i);
      await done();
      work = Math.min(work, ((await worked()) - before) / count);
    }
    // Asking all the time costs time as well, so it has a turn of its own.
    let block = Infinity;
    for (let i = 3; i < (once ? 4 : 6); i++) {
      await p.evaluate(() => window.measure(true));
      await run(i);
      await done();
      const took = await p.evaluate(() => window.measure(false));
      block = Math.min(block, took);
    }
    results.push({ name, limit: limit * factor, work, block });
  };
  const press = (key) => () => p.keyboard.press(key);

  // A mind map with 4041 topics.
  await button("Add illustration").click();
  await canvas.press("b");
  await panel.getByText("From a text").click();
  const field = panel.getByLabel("Lines of the map");
  await p.evaluate(
    (text) => navigator.clipboard.writeText(text),
    lines.join("\n"),
  );
  await step("Paste 4041 lines", 40, async () => {
    await field.focus();
    await p.keyboard.press("ControlOrMeta+a");
    await p.keyboard.press("ControlOrMeta+v");
  });
  await step(
    "Make a map of them",
    longest,
    () => button("Make a map").click(),
    {
      done: () => outline.waitFor(),
      once: true,
    },
  );
  await canvas.focus();
  await step("New topic", 16, press("Tab"));
  await step("Write a letter", 10, (i) => p.keyboard.type("abcdef"[i]));
  await step("Leave the field", longest, press("Enter"), { once: true });
  await step("Go to another topic", 5, press("ArrowLeft"));
  await step("Undo", 8, press("ControlOrMeta+z"));
  await step("Redo", 8, press("ControlOrMeta+Shift+z"));
  await inPanel("Map").click();
  await step("Other theme", 75, (i) =>
    inPanel(["Plum", "Harbor", "Ember"][i % 3]).click(),
  );
  await step("Other arrangement", 45, (i) =>
    inPanel(["Organization, down", "Grid", "To the right"][i % 3]).click(),
  );
  await step("Open the outline", 8, () => outline.click());
  await step("Search", 8, () =>
    panel.getByLabel("Search topics").pressSequentially("leaf"),
  );
  const { x, y, width, height } = await canvas.boundingBox();
  await p.mouse.move(x + width * 0.7, y + height / 2);
  const wheel = async (dx, dy) => {
    for (let i = 0; i < 20; i++) {
      await p.mouse.wheel(dx, dy);
      await p.waitForTimeout(8);
    }
  };
  await step("Move the view", 5, () => wheel(20, 60), { count: 20 });
  await step(
    "Zoom",
    5,
    async () => {
      await p.keyboard.down("Control");
      await wheel(0, 30);
      await p.keyboard.up("Control");
      await p.waitForTimeout(150);
    },
    { count: 20 },
  );
  await step("Show everything", 5, press("Shift+1"));
  await step(
    "Move the pointer",
    2,
    async () => {
      for (let i = 0; i < 30; i++)
        await p.mouse.move(x + 500 + i * 20, y + 200 + i * 10);
    },
    { count: 30 },
  );
  await step("Keep a draft", 5, () => p.waitForTimeout(700));
  await inPanel("Map").click();
  let file;
  await step("Export a file", 15, async () => {
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      button("XMind file").click(),
    ]);
    file = await readFile(await download.path());
  });
  await p
    .locator("lit-designer")
    .getByLabel("Name", { exact: true })
    .fill("Large");
  await step("Save", longest, () => button("Save illustration").click(), {
    done: () => p.getByText("Saved Large.").waitFor(),
    once: true,
  });
  await p.locator(".asset-card").filter({ hasText: "Large" }).click();
  await step("Open it again", longest, () => button("Edit drawing").click(), {
    done: async () => {
      await canvas.waitFor();
      await painted();
    },
    once: true,
  });
  await canvas.press("Escape");
  await canvas.press("b");
  await step(
    "Open a file",
    longest,
    () =>
      panel.locator("input[type=file]").setInputFiles({
        name: "Big.xmind",
        mimeType: "application/octet-stream",
        buffer: file,
      }),
    { done: () => outline.waitFor(), once: true },
  );

  // A table with 1000 rows and 12 columns.
  const cells = Array.from({ length: 1000 }, (_, row) =>
    Array.from({ length: 12 }, (_, i) => `Cell ${i} of ${row}`).join("\t"),
  );
  await p.evaluate(
    (text) => navigator.clipboard.writeText(text),
    cells.join("\n"),
  );
  const status = p.locator("lit-designer").getByRole("status");
  await canvas.focus();
  for (let i = 0; i < 3; i++) await p.keyboard.press("Escape");
  await step("Paste 12,000 cells", longest, press("ControlOrMeta+v"), {
    done: async () => {
      await status.getByText("Row 1, column 1: Cell 0 of 0").waitFor();
      await painted();
    },
    once: true,
  });
  await step("Go to another cell", 5, press("ArrowDown"));
  await step("Write a letter in a cell", 8, (i) =>
    p.keyboard.type("abcdef"[i]),
  );
  await step("Leave the cell", longest, press("Enter"), { once: true });
  await step("Move a row", 12, press("Alt+ArrowDown"));
  await step("Add a row", 12, press("ControlOrMeta+Enter"));
  await step("Undo in a table", 12, press("ControlOrMeta+z"));
  const slow = results.filter(
    ({ work, limit, block }) =>
      (work < Infinity && work > limit) || block > longest * factor,
  );
  const ms = (x) => (x < Infinity ? Number(x.toFixed(1)) : "");
  console.table(
    results.map((x) => ({
      Step: x.name,
      "Work (ms)": ms(x.work),
      "Allowed (ms)": ms(x.work < Infinity ? x.limit : Infinity),
      "Longest block (ms)": ms(x.block),
      Result: slow.includes(x) ? "TOO SLOW" : "ok",
    })),
  );
  if (slow.length) process.exitCode = 1;
  else console.log("Speed checks passed");
} finally {
  await browser.close();
  await endAll();
  rmSync(home, { recursive: true, force: true });
}
