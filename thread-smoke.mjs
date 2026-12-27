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
  const raw = dialog.locator(".md-raw");
  await raw.locator(".tok-strong").first().waitFor();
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
  assert.ok(aligned, "highlighted text aligns with the editable textarea");
  assert.notEqual(
    await raw
      .locator(".tok-strong")
      .first()
      .evaluate((e) => getComputedStyle(e).color),
    await raw.locator("pre").evaluate((e) => getComputedStyle(e).color),
  );
  const source =
    "**Thread details**\n\n- One\n- Two\n\n[Reference](https://example.com/)\n\n<svg onload=alert(1)>\n\n[Unsafe](javascript:alert(1))\n\n![Tracking pixel](https://example.com/pixel.png)";
  await body.fill(source);
  await dialog.getByRole("button", { name: "Visual", exact: true }).click();
  const visual = dialog.getByRole("textbox", {
    name: "Visual Markdown editor",
  });
  assert.equal(await visual.getAttribute("contenteditable"), "true");
  await visual.locator("strong").getByText("Thread details").waitFor();
  assert.equal(await visual.locator("li").count(), 2);
  assert.equal(
    await visual.locator("svg, img, a[href^='javascript:']").count(),
    0,
  );
  assert.equal(
    await visual.getByRole("link", { name: "Reference" }).getAttribute("href"),
    "https://example.com/",
  );
  await dialog.getByRole("button", { name: "Split", exact: true }).click();
  assert.equal(await body.inputValue(), source);
  await body.fill("**Thread details**\n\nEditable from both sides.");
  await visual.getByText("Editable from both sides.").waitFor();
  await visual.evaluate((element) => {
    const data = new DataTransfer();
    data.setData("text/plain", "**Safe paste**");
    data.setData(
      "text/html",
      '<img src="https://example.com/hidden.png" onerror="alert(1)">',
    );
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await visual.locator("strong").getByText("Safe paste").waitFor();
  assert.equal(await visual.locator("img").count(), 0);
  assert.ok((await body.inputValue()).includes("**Safe paste**"));
  await visual.press("Control+End");
  await visual.press("Enter");
  await visual.pressSequentially("Visual addition");
  assert.ok((await body.inputValue()).includes("Visual addition"));
  await save();
  await button("Markdown conversation").click();
  const threadUrl = p.url();
  assert.match(threadUrl, /\/discussions\/[a-f0-9-]+$/);
  const composer = p.locator(".comment-form");
  const replyInput = composer.getByLabel("Write a reply");
  await composer.getByRole("button", { name: "Split", exact: true }).click();
  await replyInput.fill("A reply");
  const replyVisual = composer.getByRole("textbox", {
    name: "Visual Markdown editor",
  });
  await replyVisual.getByText("A reply").waitFor();
  await replyVisual.evaluate((element) => {
    element.focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await composer.getByRole("button", { name: "Bold", exact: true }).click();
  await replyVisual.locator("strong").getByText("A reply").waitFor();
  assert.equal(await replyInput.inputValue(), "**A reply**");
  await composer.getByRole("button", { name: "Raw", exact: true }).click();
  await composer.locator(".tok-strong").first().waitFor();
  assert.equal(await replyInput.inputValue(), "**A reply**");
  await button("Post reply").click();
  const reply = p.locator(".comments").getByText("A reply", { exact: true });
  await reply.waitFor();
  await p.reload();
  await reply.waitFor();
  assert.equal(p.url(), threadUrl);
}
