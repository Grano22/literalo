// The spec sync and the plugins in the browser.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { endAll, project, start } from "./server.mjs";

const home = mkdtempSync(join(tmpdir(), "lit-specs-"));
const root = realpathSync(mkdtempSync(join(tmpdir(), "lit-repo-")));
const password = randomUUID();
const shots = process.env.SMOKE_SHOTS;
const git = (...args) =>
  spawnSync("git", [
    ...["-c", "user.name=t", "-c", "user.email=t@t.invalid"],
    ...["-c", "commit.gpgsign=false", "-C", root, ...args],
  ]);
const browser = await chromium.launch({ channel: "chrome" });
try {
  mkdirSync(join(root, "specs/001-maps"), { recursive: true });
  const spec = join(root, "specs/001-maps/spec.md");
  writeFileSync(
    join(root, "specs/README.md"),
    "| Spec | Status |\n| --- | --- |\n| [001 Maps](001-maps/spec.md) | Draft |\n",
  );
  writeFileSync(
    spec,
    "# Maps\n\n## Acceptance criteria\n\n- **AC1** It opens in `one` second.\n",
  );
  writeFileSync(
    join(root, "specs/001-maps/tasks.md"),
    "# Tasks\n\n- [ ] Draw\n",
  );
  for (const args of [
    ["init", "-q"],
    ["add", "-A"],
    ["commit", "-qm", "x"],
  ])
    git(...args);

  const server = await start(home, 4375);
  const admin = server.client();
  await admin.post("/account/setup", { token: server.setup, password });
  await admin.signIn("admin@literalo.invalid", password);
  const app = {
    ...project("Atlas"),
    data: { Locations: "https://a.invalid\n" + root },
  };
  const inside = (kind, title, data) => ({
    ...{ ...project(title), kind, parent: app.id, data },
  });
  const maps = inside("Feature", "Maps", {
    "Mentioned in": "specs/001-maps/spec.md",
  });
  const draw = inside("Ticket", "Draw", {
    ...{ Status: "Merged", Feature: maps.id },
    "Acceptance criteria": "- [ ] AC1: It opens in two seconds.",
  });
  const tracks = inside("Feature", "Tracks", { Description: "Share tracks." });
  for (const item of [app, maps, draw, tracks])
    assert.equal(await admin.save(item), "saved");

  const page = await browser.newPage({
    viewport: { width: 1280, height: 1000 },
  });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(server.origin + "/projects/" + app.id);
  await page.getByLabel("Email *").fill("admin@literalo.invalid");
  await page.getByLabel("Password *").fill(password);
  await page.keyboard.press("Enter");
  const panel = page.locator("lit-spec-sync");
  const folder = panel.getByLabel("Project folder");
  await folder.waitFor();
  errors.length = 0;

  // The location is suggested, and a wrong folder is explained.
  assert.equal(await folder.inputValue(), root);
  await folder.fill("specs");
  await panel.getByRole("button", { name: "Connect folder" }).click();
  await panel.getByText("Type the full path").waitFor();
  assert.equal(await folder.inputValue(), "specs");
  errors.length = 0; // The browser logs the refusal.
  await folder.fill(root);
  await panel.getByRole("button", { name: "Connect folder" }).click();

  const group = (name) => panel.getByRole("group", { name });
  await group("New spec Tracks").waitFor();
  await panel.getByText("not been compared before").waitFor();
  assert.match(
    await group("New spec Tracks").innerText(),
    /specs\/002-tracks\/spec\.md[^]*\+ # Tracks[^]*specs\/README\.md[^]*\+ \| \[002 Tracks\]/,
  );
  await group("Task state Draw").getByText("Waits for evidence").waitFor();
  const both = group("Criterion Draw");
  await both.getByText("Both sides differ").waitFor();
  if (shots) {
    await panel.screenshot({ path: join(shots, "spec-sync.png") });
    await page.setViewportSize({ width: 390, height: 800 });
    await panel.screenshot({ path: join(shots, "spec-sync-narrow.png") });
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    assert.ok(wide <= 0, "The page is too wide by " + wide);
    await page.setViewportSize({ width: 1280, height: 1000 });
  }

  // Only what is clear is selected at once. A conflict takes one side.
  await panel
    .getByRole("button", { name: "Select all that are clear" })
    .click();
  await panel.getByRole("button", { name: "Apply selected: 1" }).waitFor();
  await both.getByLabel("Change it in Literalo").check();
  await both.getByLabel("Write to the file").check();
  await both
    .getByLabel("Change it in Literalo")
    .and(page.locator(":not(:checked)"))
    .waitFor();
  await panel.getByRole("button", { name: "Apply selected: 2" }).click();
  await panel.getByText("Applied: 2. Look at the changes in Git").waitFor();
  assert.match(
    readFileSync(spec, "utf8"),
    /- \*\*AC1\*\* It opens in two seconds\.\n$/,
  );
  assert.equal(await panel.getByRole("group").count(), 1);

  // Turned off, the panel is gone at once.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Plugins" }).click();
  const toggle = page.getByRole("switch", { name: "Spec sync" });
  assert.equal(await toggle.isChecked(), true);
  if (shots) await page.screenshot({ path: join(shots, "plugins.png") });
  await toggle.click();
  await page.waitForFunction(() => !document.querySelector("lit-spec-sync"));
  assert.equal(await toggle.isChecked(), false);
  await toggle.click();
  await page.locator("lit-spec-sync").waitFor({ state: "attached" });
  assert.deepEqual(errors, []);
  console.log("Spec sync page passed");
} finally {
  await browser.close();
  await endAll();
  for (const path of [home, root])
    rmSync(path, { recursive: true, force: true });
}
