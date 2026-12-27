import assert from "node:assert/strict";
/** Threads have a type that is chosen, shown and used as a filter. */
export async function checkThreads(p, shot) {
  const dialog = p.locator("dialog");
  const save = async () => {
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
  };
  const entry = (title) => p.locator("article").filter({ hasText: title });
  const filter = p.getByRole("group", { name: "Filter by thread type" });
  await entry("Ideas").getByText("General").waitFor();
  assert.equal(await filter.count(), 0, "one type needs no filter");

  await p.getByRole("button", { name: "+ New Discussion" }).click();
  await dialog.getByRole("radio").first().waitFor();
  assert.equal(await dialog.getByRole("radio").count(), 6);
  assert.ok(await dialog.getByRole("radio", { name: "General" }).isChecked());
  await p.locator("[name=title]").fill("Who else does this?");
  await dialog.getByRole("radio", { name: "General" }).focus();
  for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowRight");
  assert.ok(
    await dialog.getByRole("radio", { name: "Market analysis" }).isChecked(),
  );
  await shot("thread-types");
  await save();
  const market = entry("Who else does this?");
  await market.getByText("Market analysis").waitFor();

  await filter.getByRole("button", { name: "Market analysis 1" }).click();
  await entry("Ideas").waitFor({ state: "detached" });
  await market.getByRole("button", { name: "Edit" }).click();
  await dialog.getByRole("radio", { name: "Technology research" }).check();
  await save();
  await p.getByRole("heading", { name: "No matches" }).waitFor();
  await filter.getByRole("button", { name: "All 2" }).click();
  await market.getByText("Technology research").waitFor();
  await filter.getByRole("button", { name: "Technology research 1" }).waitFor();
  // The remaining checks follow the first thread.
  await filter.getByRole("button", { name: "General 1" }).click();
  await market.waitFor({ state: "detached" });
}

export async function checkDiscussionMarkdown(p) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const dialog = p.locator("dialog");
  const save = async () => {
    await button("Save").click();
    await dialog.waitFor({ state: "hidden" });
  };
  await button("+ New Project").click();
  await dialog.locator("[name=title]").fill("Markdown workspace");
  await save();
  await button("Discussions").click();
  await button("+ New Discussion").click();
  await dialog.locator("[name=title]").fill("Markdown conversation");
  const body = dialog.getByLabel("Thread body (Markdown)");
  await body.fill("Thread details");
  await body.selectText();
  await dialog.getByRole("button", { name: "Bold", exact: true }).click();
  assert.equal(await body.inputValue(), "**Thread details**");
  await dialog
    .getByRole("button", { name: "Raw Markdown", exact: true })
    .click();
  const raw = dialog.locator(".markdown-raw");
  await raw.locator(".syntax-token").first().waitFor();
  assert.equal(await body.inputValue(), "**Thread details**");
  const aligned = await raw.evaluate((container) => {
    const textarea = container
      .querySelector("textarea")
      .getBoundingClientRect();
    const mirror = container.querySelector("pre").getBoundingClientRect();
    return (
      Math.abs(textarea.top - mirror.top) < 1 &&
      Math.abs(textarea.left - mirror.left) < 1
    );
  });
  assert.ok(aligned, "syntax overlay aligns with the editable textarea");
  await body.fill(
    "**Thread details**\n\n- One\n- Two\n\n[Reference](https://example.com/)\n\n<svg onload=alert(1)>\n\n[Unsafe](javascript:alert(1))\n\n![Tracking pixel](https://example.com/pixel.png)",
  );
  await dialog.getByRole("button", { name: "Preview Markdown" }).click();
  const preview = dialog.getByRole("region", { name: "Markdown preview" });
  await preview.locator("strong").getByText("Thread details").waitFor();
  assert.equal(await preview.locator("li").count(), 2);
  assert.equal(
    await preview.locator("svg, img, a[href^='javascript:']").count(),
    0,
  );
  assert.equal(
    await preview.getByRole("link", { name: "Reference" }).getAttribute("href"),
    "https://example.com/",
  );
  await save();
  await button("Markdown conversation").click();
  const threadUrl = p.url();
  assert.match(threadUrl, /\/discussions\/[a-f0-9-]+$/);
  const composer = p.locator(".comment-form");
  const replyInput = composer.getByLabel("Write a reply");
  await replyInput.fill("A reply");
  await replyInput.selectText();
  await composer.getByRole("button", { name: "Bold", exact: true }).click();
  assert.equal(await replyInput.inputValue(), "**A reply**");
  await composer
    .getByRole("button", { name: "Raw Markdown", exact: true })
    .click();
  await composer.locator(".syntax-token").first().waitFor();
  await replyInput.fill("**A reply** with `code`.");
  await composer.getByRole("button", { name: "Toolbar", exact: true }).click();
  assert.equal(await replyInput.inputValue(), "**A reply** with `code`.");
  await composer.getByRole("button", { name: "Preview Markdown" }).click();
  await composer.locator("code").getByText("code", { exact: true }).waitFor();
  await button("Post reply").click();
  const reply = p.locator(".comments").getByText("A reply", { exact: true });
  await reply.waitFor();
  await p.reload();
  await reply.waitFor();
  assert.equal(p.url(), threadUrl);
}
