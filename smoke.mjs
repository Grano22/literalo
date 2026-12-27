import { checkEditor, checkStoredAssets } from "./editor-smoke.mjs";
import { checkBoard } from "./board-smoke.mjs";
import { checkMindMaps } from "./mind-smoke.mjs";
import { checkArchitecture } from "./architecture-smoke.mjs";
import {
  checkArranging,
  checkCards,
  checkComponents,
  checkDrawing,
  checkIcons,
  checkTables,
  checkImages,
  checkKeys,
  checkNotes,
} from "./drawing-smoke.mjs";
import { checkAssets } from "./asset-smoke.mjs";
import { checkModels } from "./model-smoke.mjs";
import { checkPhotos } from "./photo-smoke.mjs";
import { checkThreads, checkDiscussionMarkdown } from "./thread-smoke.mjs";
import { checkFeature } from "./feature-smoke.mjs";
import { checkPortfolio } from "./portfolio-smoke.mjs";
import { randomBytes, randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import {
  copyFileSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";
const home = realpathSync(mkdtempSync(join(tmpdir(), "literalo-")));
const binary = process.argv[2] && join(home, "literalo");
if (binary) copyFileSync(process.argv[2], binary);
let server;
async function start(env = {}) {
  server = spawn(binary || "bun", binary ? [] : ["server.ts"], {
    cwd: binary ? home : undefined,
    env: {
      ...(binary ? { PATH: "", HOME: home } : process.env),
      LITERALO_HOME: home,
      LITERALO_ADMIN_EMAIL: "admin@literalo.invalid",
      SMTP_HOST: "",
      LITERALO_MAILPIT: "0",
      GOOGLE_CLIENT_ID: "",
      OIDC_CLIENT_ID: "",
      PORT: "4397",
      LITERALO_SYNC: "",
      LITERALO_SYNC_FILE: "",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.pipe(process.stderr, { end: false });
  const [data] = await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Server stopped");
    }),
  ]);
  return data.toString().split("\n")[0].trim();
}
async function stop() {
  if (server?.exitCode === null && !server.signalCode) {
    // Closes after the recovery helper finished too.
    const done = once(server, "close");
    server.kill();
    await done;
  }
}
// Set SMOKE_SHOTS to a directory to keep screenshots for visual review.
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await (
    await browser.newContext({ reducedMotion: "reduce" })
  ).newPage();
  p.setDefaultTimeout(3000);
  p.on("pageerror", console.error);
  let lastSaveRequest;
  const searchRequests = [];
  p.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/rpc/save"
    ) {
      lastSaveRequest = {
        url: new URL(request.url()).pathname + new URL(request.url()).search,
        headers: Object.fromEntries(
          Object.entries(request.headers()).filter(
            ([name]) => name === "content-type" || name.startsWith("x-orpc-"),
          ),
        ),
        body: request.postData(),
      };
    }
    if (request.url().includes("/accounts/search?q="))
      searchRequests.push(request.url());
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  const url = await start();
  assert.equal((await fetch(new URL("/events", url))).status, 401);
  assert.equal(
    (await fetch(new URL("/accounts/search?q=ad", url))).status,
    401,
  );
  for (const resource of ["about.md", "robots.txt", "llms.txt", "410.html"]) {
    assert.equal(
      (await fetch(new URL(resource, url))).status,
      resource === "410.html" ? 410 : 200,
      resource,
    );
  }
  await p.goto(url);
  const adminPassword = randomBytes(24).toString("hex");
  await p.getByLabel("New password").fill(adminPassword);
  await p.getByRole("button", { name: "Set up administrator" }).click();
  const shot = (name) =>
    process.env.SMOKE_SHOTS &&
    p.screenshot({
      path: join(process.env.SMOKE_SHOTS, name + ".png"),
      fullPage: true,
    });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  async function create(name, title) {
    await click(name);
    await p.locator("[name=title]").fill(title);
    await click("Save");
    await p.locator("dialog").waitFor({ state: "hidden" });
  }
  async function fullSmoke() {
    await click("Account settings for Administrator");
    await p.getByRole("heading", { name: "Passkeys" }).waitFor();
    const picture = p.getByLabel("Profile picture", { exact: true });
    await picture.setInputFiles({
      name: "fake.png",
      mimeType: "image/png",
      buffer: Buffer.from("not an image"),
    });
    await p.getByText(/Could not use this picture/).waitFor();
    await picture.setInputFiles({
      name: "me.png",
      mimeType: "image/png",
      buffer: await p.screenshot(),
    });
    await p.getByRole("button", { name: "Remove picture" }).waitFor();
    const avatar = p.locator("img.avatar-large");
    assert.equal(
      await avatar.evaluate((e) => e.decode().then(() => e.naturalWidth)),
      256,
    );
    assert.equal(await p.locator("lit-service-accounts").count(), 0);
    assert.equal(await p.locator("lit-sync-settings").count(), 0);
    assert.equal(await p.locator("lit-email-settings").count(), 0);
    await click("Back to workspace");
    await p.locator("header img.avatar").waitFor();
    await click("Settings");
    const settingsTab = (name) => p.getByRole("tab", { name, exact: true });
    const panel = p.getByRole("tabpanel");
    await panel.getByText("admin@literalo.invalid").waitFor();
    await settingsTab("Accounts").press("ArrowDown");
    await settingsTab("Self-registration").press("ArrowDown");
    await panel.getByRole("button", { name: "Save email settings" }).waitFor();
    assert.equal(await panel.count(), 1);
    assert.equal(await p.getByRole("heading", { name: "Passkeys" }).count(), 0);
    await settingsTab("Email delivery").press("ArrowDown");
    await p
      .getByRole("tab", { name: "Email outbox", exact: true, selected: true })
      .waitFor();
    await panel.getByText("Awaiting retry", { exact: true }).waitFor();
    await settingsTab("External sync").click();
    await panel
      .getByText("No connection test recorded.", { exact: true })
      .waitFor();
    await panel.getByRole("switch", { name: /Store attachments/ }).check();
    await panel.getByLabel("Bucket").waitFor();
    await panel
      .getByRole("switch", { name: "Sync accounts, passwords and passkeys" })
      .check();
    await click("Generate key");
    await p.waitForFunction(() =>
      [...document.querySelectorAll("lit-sync-settings input")].some((input) =>
        /^[\w-]{43}$/.test(input.value),
      ),
    );
    await shot("sync-edit");
    await click("Projects");
    await click("+ New Project");
    const title = p.locator("[name=title]");
    const save = p.getByRole("button", { name: "Save", exact: true });
    assert.ok(await title.evaluate((e) => e.required));
    await title.fill("   ");
    assert.ok(await save.isDisabled());
    await title.fill("Atlas");
    await checkEditor(p);
    const owner = p.getByRole("combobox", { name: "Owner" });
    await owner.fill("ad");
    await p.waitForTimeout(100);
    assert.equal(searchRequests.length, 0, "owner lookup waits for debounce");
    await p
      .getByRole("option", { name: /Administrator.*admin@literalo\.invalid/ })
      .waitFor();
    assert.equal(searchRequests.length, 1);
    const accountResults = await p.evaluate(async () =>
      (await fetch("/accounts/search?q=ad")).json(),
    );
    assert.deepEqual(Object.keys(accountResults[0]).sort(), [
      "email",
      "id",
      "name",
    ]);
    await owner.press("ArrowDown");
    await owner.press("Enter");
    await p
      .getByText("Administrator · admin@literalo.invalid", { exact: true })
      .waitFor();
    await p.getByRole("button", { name: "Clear owner" }).click();
    await owner.fill("admin");
    await p
      .getByRole("option", { name: /Administrator.*admin@literalo\.invalid/ })
      .click();
    await p
      .getByText("Administrator · admin@literalo.invalid", { exact: true })
      .waitFor();
    const body = p.locator(".editor-body");
    const columns = () =>
      body.evaluate(
        (e) => getComputedStyle(e).gridTemplateColumns.split(" ").length,
      );
    assert.equal(await columns(), 2);
    await p.setViewportSize({ width: 375, height: 667 });
    assert.equal(await columns(), 1);
    assert.ok(await body.evaluate((e) => e.scrollWidth <= e.clientWidth));
    await p.getByLabel("Category").fill("Northwind");
    await save.click();
    await p.locator("dialog").waitFor({ state: "hidden" });
    const invalidRequest = JSON.parse(lastSaveRequest.body);
    const invalidInput = invalidRequest.json;
    assert.ok(invalidInput?.key && invalidInput.item);
    const savedKey = invalidInput.key;
    invalidInput.key = randomUUID();
    assert.notEqual(invalidInput.key, savedKey);
    const findProject = (value) => {
      if (!value || typeof value !== "object") return null;
      if (value.kind === "Project" && value.data?.Owner) return value;
      for (const child of Object.values(value)) {
        const found = findProject(child);
        if (found) return found;
      }
      return null;
    };
    const invalidProject = findProject(invalidRequest);
    assert.ok(
      invalidProject,
      "project save request includes selected owner ID",
    );
    invalidProject.id = randomUUID();
    invalidProject.revision = 0;
    invalidProject.data.Owner = "not-a-real-account";
    const invalidResponse = await p.evaluate(
      async (request) => {
        const response = await fetch(request.url, {
          method: "POST",
          headers: request.headers,
          body: JSON.stringify(request.body),
        });
        return { status: response.status, text: await response.text() };
      },
      { ...lastSaveRequest, body: invalidRequest },
    );
    assert.equal(invalidResponse.status, 200);
    assert.equal(
      JSON.parse(invalidResponse.text).json,
      "conflict",
      "fresh save key with an invalid owner ID is rejected",
    );
    await p.setViewportSize({ width: 1280, height: 800 });
    await p
      .locator("lit-portfolio .owner-selection")
      .getByText("Administrator · admin@literalo.invalid", { exact: true })
      .waitFor();
    await checkPortfolio(p, shot);
    await click("Projects");
    await click("+ New Project");
    await title.fill("Borealis");
    await p.getByLabel("Category").fill("Canopy");
    await p.getByRole("combobox", { name: "Owner" }).fill("admin");
    await p
      .getByRole("option", { name: /Administrator.*admin@literalo\.invalid/ })
      .waitFor();
    await click("Save");
    await p.locator("dialog").waitFor({ state: "hidden" });
    const borealis = p.locator("lit-portfolio");
    await p.locator(".breadcrumbs").getByText("Borealis").waitFor();
    assert.equal(
      await borealis
        .getByText("Administrator · admin@literalo.invalid", { exact: true })
        .count(),
      0,
      "query text without selecting a suggestion is not saved",
    );
    await click("Projects");
    const filter = p.getByLabel("Filter by");
    const search = p.getByLabel("Search");
    await filter.selectOption("Category");
    await search.fill("Northwind");
    await p.getByRole("button", { name: "Atlas →" }).waitFor();
    await p.locator("article").nth(1).waitFor({ state: "detached" });
    assert.equal(await p.locator("article").count(), 1);
    assert.ok(
      await p.getByRole("button", { name: "Atlas →", exact: true }).isVisible(),
    );
    assert.equal(
      await p.getByRole("button", { name: "Borealis →", exact: true }).count(),
      0,
    );
    await filter.selectOption("");
    await search.fill("Canopy");
    await p.getByRole("button", { name: "Borealis →" }).waitFor();
    await p.locator("article").nth(1).waitFor({ state: "detached" });
    assert.equal(await p.locator("article").count(), 1);
    assert.ok(
      await p
        .getByRole("button", { name: "Borealis →", exact: true })
        .isVisible(),
    );
    assert.equal(
      await p.getByRole("button", { name: "Atlas →", exact: true }).count(),
      0,
    );
    await search.fill("");
    await p.getByRole("button", { name: "Atlas →" }).waitFor();
    assert.equal(await p.locator("article").count(), 2);
    await click("Atlas →");
    await click("Features");
    const tab = await p.context().newPage();
    await tab.goto(new URL("/", url).href);
    await tab.getByText("Atlas →").click();
    await tab.getByText("Features", { exact: true }).click();
    await click("+ New Feature");
    await p.locator("[name=title]").fill("Sync");
    await p.getByLabel("Restricted").check();
    await click("Save");
    await tab.getByText("Restricted", { exact: true }).waitFor();
    await tab.close();
    await checkFeature(p, shot);
    await checkAssets(p, shot);
    await checkModels(p, shot);
    await checkPhotos(p, shot);
    await checkDrawing(p, shot);
    await checkArranging(p, shot);
    await checkKeys(p);
    await checkNotes(p, shot);
    await checkIcons(p, shot);
    await checkTables(p, shot);
    await checkImages(p, shot);
    await checkComponents(p, shot);
    await checkCards(p, shot);
    await checkMindMaps(p, shot);
    await checkArchitecture(p, shot);
    await click("Discussions");
    await create("+ New Discussion", "Ideas");
    await checkThreads(p, shot);
    await click("Reply");
    assert.ok(await title.evaluate((e) => e.required));
    await p.locator("[name=title]").fill("Consider this");
    await p.locator("input[type=file]").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("notes"),
    });
    await click("Save");
    await p.getByText("Download notes.txt").waitFor();
    await click("Create ticket");
    assert.ok(
      await p
        .locator("dialog select")
        .first()
        .evaluate((e) => e.required && e.value === "Draft"),
    );
    await click("Save");
    const idea = p.locator("article").filter({ hasText: "Ideas" });
    await idea.locator("select").selectOption({ label: "Testing" });
    await p
      .locator("section")
      .filter({ hasText: "Testing · 1" })
      .first()
      .waitFor();
    await click("Undo move");
    await p.getByText("Draft · 2").waitFor();
    await checkBoard(p, idea, shot);
    await idea.locator("select").selectOption({ label: "Testing" });
    await p.getByText("Testing · 1").waitFor();
    if (binary) {
      await click("Project Portfolio");
      await p.getByLabel("Locations", { exact: true }).fill(home);
      await p.getByLabel("Locations", { exact: true }).blur();
      await p.getByText("Saved · Locations").waitFor();
    }
    await p.goto("about:blank");
    await stop();
    await p.goto(await start());

    if (binary)
      await p.getByRole("heading", { name: "Project Portfolio" }).waitFor();
    else await click("Atlas →");
    await checkStoredAssets(p);
    await click("Tickets");
    await p.getByText("Testing · 1").waitFor();
    await p.getByText("Consider this", { exact: true }).waitFor();

    await p.goto("about:blank");
    await stop();
    const settingsFile = join(home, "sync.settings.json");
    writeFileSync(
      settingsFile,
      JSON.stringify({
        global: {
          database: "postgres://user:hidden-secret@127.0.0.1:1/literalo",
          namespace: "from-file",
        },
      }),
    );
    await p.goto(await start({ LITERALO_SYNC_FILE: settingsFile }));
    await click("Settings");
    await click("New service account");
    await panel.getByLabel("Name", { exact: true }).fill("Assistant");
    await panel.getByLabel("All projects, including future projects").check();
    await panel.getByLabel("Ticket Read", { exact: true }).check();
    await click("Create service account");
    await panel.getByLabel(/Copy this token now/).waitFor();
    await panel.getByRole("button", { name: "Revoke" }).waitFor();
    await panel.getByLabel(/Copy this token now/).evaluate((e) => {
      e.value = "hidden";
    });
    await shot("service-accounts");
    await settingsTab("Email delivery").click();
    await shot("email");
    await settingsTab("Email outbox").click();
    await panel.getByText("Awaiting retry", { exact: true }).waitFor();
    await shot("outbox");
    await settingsTab("External sync").click();
    await panel.getByText("from-file", { exact: true }).waitFor();
    await panel.getByText("Source · Server settings file").waitFor();
    await panel.getByText(/come from the server settings file/).waitFor();
    assert.equal(await panel.locator("input").count(), 0);
    assert.equal(
      await panel.getByRole("button", { name: /Save|Reset|Disable/ }).count(),
      0,
    );
    assert.ok(!(await panel.innerHTML()).includes("hidden-secret"));
    await shot("sync-locked");
    await p.setViewportSize({ width: 375, height: 667 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "settings fit a phone",
    );
    await shot("phone");
    await p.setViewportSize({ width: 1280, height: 800 });
    await click("Account settings for Administrator");
    await p.getByRole("heading", { name: "Passkeys" }).waitFor();
    await shot("user");
    console.log("passed");
  }
  try {
    if (process.env.SMOKE_DISCUSSIONS_ONLY) {
      await checkDiscussionMarkdown(p);
      console.log("Discussion Markdown smoke passed");
    } else await fullSmoke();
  } catch (e) {
    console.log((await p.locator("body").innerText()).slice(-500));
    throw e;
  }
} finally {
  await browser.close();
  await stop();
  rmSync(home, { recursive: true, force: true });
}
