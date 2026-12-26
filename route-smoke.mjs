import assert from "node:assert/strict";
/** Starts on the page of the feature Sync and ends in the feature list. */
export async function checkRoutes(p) {
  const crumbs = p.locator(".breadcrumbs:visible");
  const levels = async (...expected) => {
    for (let i = 0; ; i++) {
      const found = await crumbs.locator("li").allInnerTexts();
      if (found.join() === expected.join()) return;
      assert.ok(i < 60, found.join() + " should be " + expected.join());
      await p.waitForTimeout(50);
    }
  };
  const heading = p.getByRole("heading", { level: 1 });
  await levels("Projects", "Atlas", "Features", "Sync");
  assert.equal(
    await p.title(),
    "Sync · Features · Atlas · Projects · Literalo",
  );
  const deep = p.url();
  await p.reload();
  await levels("Projects", "Atlas", "Features", "Sync");
  await p.locator("lit-feature").waitFor();
  await crumbs.getByText("Atlas").click();
  await levels("Projects", "Atlas");
  await p.goBack();
  await p.locator("lit-feature").waitFor();
  await p.goForward();
  await p.locator("lit-portfolio").waitFor();

  await p.getByRole("button", { name: "Settings", exact: true }).click();
  await levels("Projects", "Settings");
  assert.ok(await heading.evaluate((e) => e === document.activeElement));
  assert.equal(new URL(p.url()).pathname, "/settings");
  await p.reload();
  await p.getByRole("tab", { name: "Accounts" }).waitFor();
  // The way back from the own account leads to where it was opened.
  await p.getByRole("button", { name: /^Account settings for/ }).click();
  await p.getByRole("button", { name: "Back to workspace" }).click();
  await p.getByRole("tab", { name: "Accounts" }).waitFor();
  await levels("Projects", "Settings");
  await crumbs.getByText("Projects").click();
  await levels("Projects");

  await p.goto(deep.slice(0, -36) + crypto.randomUUID());
  await p.getByText("This page does not exist anymore.").waitFor();
  await levels("Projects");

  // A link opened before signing in is remembered.
  const guest = await (await p.context().browser().newContext()).newPage();
  await guest.goto(deep);
  await guest.getByRole("button", { name: "Sign in", exact: true }).waitFor();
  assert.equal(guest.url(), deep);
  await guest.context().close();

  await p.goto(deep);
  await crumbs.getByText("Features").click();
  await heading.getByText("Features").waitFor();
  await levels("Projects", "Atlas", "Features");
}
