// Takes the pictures and the recording of the README, with a made-up product.
// Run it with npm run screenshots. Needs Chrome, ffmpeg and the free port 4371.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
import { endAll, start } from "../tests/server.mjs";
import { board, logo, nimbus, records, tickets } from "./demo.mjs";

const out = "docs/images/";
const home = mkdtempSync(join(tmpdir(), "lit-demo-"));
const password = randomUUID();
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const server = await start(home, 4371);
  const at = `${server.origin}/projects/${nimbus.id}`;
  await fill(server);
  const pictures = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    deviceScaleFactor: 2,
  });
  const page = await pictures.newPage();
  await signIn(page, server.origin);
  await takePictures(page, server.origin, at);
  const film = await browser.newContext({
    viewport: { width: 1280, height: 760 },
    storageState: await pictures.storageState(),
  });
  await record(await film.newPage(), at);
} finally {
  await browser.close();
  await endAll();
  rmSync(home, { recursive: true, force: true });
}

async function fill(server) {
  const admin = server.client();
  await admin.post("/account/setup", { token: server.setup, password });
  await admin.signIn("admin@literalo.invalid", password);
  const db = new DatabaseSync(join(home, "accounts.sqlite"));
  db.exec(`PRAGMA busy_timeout=5000; UPDATE "user" SET name='Maya Lind'`);
  db.close();
  const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
  await page.setContent(`<body style="margin:0">${logo}</body>`);
  const picture = await page.screenshot({ omitBackground: true });
  await page.close();
  const content = picture.toString("base64");
  nimbus.assets = { Logo: [{ name: "logo.png", type: "image/png", content }] };
  for (const item of records) {
    const saved = await admin.save(item);
    if (saved !== "saved") throw Error(`${item.title}: ${saved}`);
  }
}
async function signIn(page, origin) {
  await page.goto(origin);
  await page.getByLabel("Email *").fill("admin@literalo.invalid");
  await page.getByLabel("Password *").fill(password);
  await page.keyboard.press("Enter");
  await page.getByText("Nimbus").first().waitFor();
}
/** Puts the whole board on a new illustration and shows all of it. */
async function paste(page, at) {
  await page.goto(at + "/assets/new");
  await page.getByRole("application", { name: "Drawing area" }).focus();
  await page.evaluate((pieces) => {
    const data = new DataTransfer();
    data.setData("application/x-literalo", JSON.stringify(pieces));
    document.activeElement.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
    );
  }, board);
  await page.waitForTimeout(1200);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+1");
  await page.waitForTimeout(800);
}
async function takePictures(page, origin, at) {
  const shot = async (name) => {
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, name + ".png") });
  };
  for (const [name, address] of [
    ["projects", origin],
    ["portfolio", at],
    ["tickets", at + "/tickets"],
    ["ticket", at + "/tickets/" + tickets[4].id],
    ["discussions", at + "/discussions"],
    ["features", at + "/features"],
  ]) {
    await page.goto(address);
    await page.locator("main h1, main .heading").first().waitFor();
    await shot(name);
  }
  await paste(page, at);
  await shot("board");
}

/** Recordings have no pointer, so the page draws one. */
function drawPointer() {
  addEventListener("DOMContentLoaded", () => {
    const pointer = document.createElement("div");
    pointer.popover = "manual";
    Object.assign(pointer.style, {
      ...{ position: "fixed", inset: "auto", left: "0", top: "0" },
      ...{ width: "22px", height: "22px", margin: "-11px", padding: "0" },
      ...{ border: "2px solid white", borderRadius: "50%" },
      ...{ background: "rgb(11 95 115 / 55%)", pointerEvents: "none" },
      ...{ boxShadow: "0 1px 6px rgb(0 0 0 / 35%)" },
    });
    document.body.append(pointer);
    const follow = ({ clientX, clientY }) => {
      pointer.style.transform = `translate(${clientX}px, ${clientY}px)`;
      // Shown again, so it is above everything that opened meanwhile.
      if (pointer.matches(":popover-open")) pointer.hidePopover();
      pointer.showPopover();
    };
    for (const type of ["pointermove", "dragover"])
      addEventListener(type, follow, true);
  });
}
async function record(page, at) {
  page.setDefaultTimeout(10_000);
  await page.addInitScript(drawPointer);
  const session = await page.context().newCDPSession(page);
  const frames = [];
  let rolling = false;
  let time = 0;
  let last = 0;
  session.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    void session.send("Page.screencastFrameAck", { sessionId });
    if (!rolling) return;
    if (last) time += metadata.timestamp - last;
    last = metadata.timestamp;
    const file = join(home, `frame-${frames.length}.jpg`);
    writeFileSync(file, Buffer.from(data, "base64"));
    frames.push({ file, time });
  });
  /** Everything between is in the recording. The rest is waiting. */
  const scene = async (run) => {
    last = 0;
    rolling = true;
    await run();
    rolling = false;
    // Nothing arrives while nothing changes, so the pause at the end is added.
    time += Date.now() / 1000 - last;
  };
  const wait = (ms) => page.waitForTimeout(ms);
  let spot = { x: 640, y: 400 };
  /** Moves like a hand, slower at both ends. */
  const move = async (x, y, ms = 600) => {
    const from = spot;
    const steps = Math.round(ms / 25);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const part = t * t * (3 - 2 * t);
      await page.mouse.move(
        from.x + (x - from.x) * part,
        from.y + (y - from.y) * part,
      );
      await wait(15);
    }
    spot = { x, y };
  };
  const middle = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    return [x + width / 2, y + height / 2];
  };
  const press = async (locator) => {
    await move(...(await middle(locator)));
    await wait(200);
    await page.mouse.down();
    await page.mouse.up();
  };
  const button = (name, from = page) =>
    from.getByRole("button", { name, exact: true });

  // A ticket goes on to the next stage.
  await page.goto(at + "/tickets");
  const title = page.getByText("Merge logbook entries of two devices").first();
  await title.waitFor();
  await page.evaluate(() => scrollTo(0, 190));
  await page.mouse.move(spot.x, spot.y);
  await session.send("Page.startScreencast", { format: "jpeg", quality: 92 });
  await scene(async () => {
    await wait(600);
    const [x, y] = await middle(title);
    await move(x, y);
    await page.mouse.down();
    await move(x + 316, y + 40, 900);
    await wait(250);
    await page.mouse.up();
    await wait(1200);
  });

  // On the board a rough drawing becomes a figure.
  await paste(page, at);
  const canvas = page.getByRole("application", { name: "Drawing area" });
  await page.mouse.move(spot.x, spot.y);
  await scene(async () => {
    await wait(800);
    await move(900, 260, 500);
    await page.keyboard.down("Control");
    for (let i = 0; i < 10; i++) {
      await page.mouse.wheel(0, -6);
      await wait(35);
    }
    await page.keyboard.up("Control");
    await wait(300);
    await canvas.press("p");
    const [x, y, r] = [660, 410, 48];
    await move(x + r, y, 500);
    await page.mouse.down();
    for (let i = 1; i <= 36; i++) {
      const turn = (i / 35) * 2 * Math.PI;
      const rough = r + 4 * Math.sin(turn * 3) + 2 * Math.cos(turn * 7);
      await page.mouse.move(
        x + rough * Math.cos(turn),
        y + rough * Math.sin(turn),
      );
      await wait(18);
    }
    await page.mouse.up();
    spot = { x: x + r, y };
    await wait(1100);
    await page.keyboard.press("Escape");
    await canvas.press("v");
    await wait(200);

    // The frames are shown like slides.
    await press(button("Present"));
    await wait(500);
    await press(button("Start presentation"));
    await wait(1300);
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("ArrowRight");
      await wait(1300);
    }
  });
  const list = frames.map(({ file, time }, i) => {
    const next = frames[i + 1]?.time ?? time + 0.5;
    return `file '${file}'\nduration ${Math.max(0.001, next - time).toFixed(4)}`;
  });
  const names = join(home, "frames.txt");
  writeFileSync(names, list.join("\n") + `\nfile '${frames.at(-1).file}'\n`);
  // Few colors that suit all scenes, and only what changed in each picture.
  const filter =
    "fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle";
  execFileSync("ffmpeg", [
    ...["-y", "-loglevel", "error", "-f", "concat", "-safe", "0"],
    ...["-i", names, "-vf", filter, join(out, "literalo.gif")],
  ]);
  console.log(`Recorded ${time.toFixed(1)} s from ${frames.length} pictures`);
}
