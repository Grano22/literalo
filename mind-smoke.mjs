import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const file = (name, text) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});
/** Draws mind maps on the board like a person does. */
export async function checkMindMaps(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const tools = designer.getByRole("toolbar", { name: "Tools" });
  const toolbar = designer.getByRole("toolbar", { name: "Selection" });
  const panel = designer.getByRole("region", { name: "Mind map" });
  const tab = (name) =>
    panel
      .getByRole("group", { name: "Show", exact: true })
      .getByRole("button", { name, exact: true })
      .click();
  const act = (name) =>
    toolbar.getByRole("button", { name, exact: true }).click();
  const until = async (what, check) => {
    let found;
    for (let i = 0; i < 80; i++) {
      found = await p.evaluate(() => {
        const key = Object.keys(sessionStorage).find((x) =>
          x.startsWith("literalo-drawing-"),
        );
        return JSON.parse(sessionStorage.getItem(key) ?? '{"pieces":[]}')
          .pieces;
      });
      if (check(found)) return found;
      await p.waitForTimeout(50);
    }
    throw Error(what + ": " + JSON.stringify(found).slice(0, 3000));
  };
  /** The topics of a map as indented words. */
  const lines = (piece) => {
    const topics = piece?.topics ?? [];
    const below = (id, deep) =>
      topics
        .filter((x) => x.parent === id && !x.at && !x.sums)
        .flatMap((x) => [" ".repeat(deep) + x.text, ...below(x.id, deep + 1)]);
    return below(undefined, 0).join("\n");
  };
  const maps = (what, text) => until(what, (all) => lines(all.at(-1)) === text);
  const topic = (all, text) => all.at(-1).topics.find((x) => x.text === text);
  const press = async (...keys) => {
    for (const key of keys) await p.keyboard.press(key);
  };
  await button("Project Portfolio").click();
  await p.getByRole("button", { name: /^View assets/ }).click();
  await button("Add illustration").click();
  await canvas.waitFor();

  // A template, and topics that are added as fast as one can type.
  await tools.getByRole("button", { name: "Mind map" }).click();
  await panel.getByRole("button", { name: "Empty map" }).click();
  await p.keyboard.type("Shop");
  await press("Tab");
  await p.keyboard.type("Market");
  await press("Tab");
  await p.keyboard.type("Rivals");
  await press("Enter", "Enter");
  await p.keyboard.type("Buyers");
  await press("Escape", "Shift+Enter");
  await p.keyboard.type("Prices");
  await press("Enter");
  const start =
    "Shop\n Main topic 1\n Main topic 2\n Main topic 3\n Main topic 4\n Market\n  Rivals\n  Prices\n  Buyers";
  await maps("typed", start);
  await designer.getByText("Topic “Prices” · level 3 · 0 below").waitFor();
  await shot("mind-typed");
  // Order, levels and undo.
  await press("Alt+ArrowUp");
  await until("moved up", (all) =>
    lines(all.at(-1)).endsWith("Prices\n  Rivals\n  Buyers"),
  );
  await press("Alt+ArrowDown", "Alt+ArrowRight");
  await until("deeper", (all) =>
    lines(all.at(-1)).endsWith("Market\n  Rivals\n   Prices\n  Buyers"),
  );
  await press("Control+z", "Control+z", "Control+z");
  await maps("undone", start);

  // Everything that a topic can hold.
  const outline = panel.getByRole("tree", { name: "Topics" });
  const choose = async (name) => {
    await tab("Outline");
    await outline.getByRole("treeitem", { name }).first().click();
    await tab("Topic");
  };
  await choose("Rivals");
  await panel.getByRole("button", { name: "Priority 1" }).click();
  await panel.getByRole("button", { name: "Priority 2" }).click();
  await panel.getByRole("button", { name: "Idea", exact: true }).click();
  await panel.getByLabel("Note").fill("Who sells\nthe same?");
  await panel.getByLabel("Web address").fill("javascript:alert(1)");
  await panel.getByLabel("Remark above the topic").fill("Ask Ada");
  await panel.getByText("Enter a web address such as").waitFor();
  await panel.getByLabel("Web address").fill("example.com");
  await panel.getByLabel("Tags").fill("study,");
  await panel.getByText("Task", { exact: true }).click();
  await panel.getByRole("button", { name: "50%" }).click();
  await panel.getByLabel("From").fill("2027-05-12");
  await panel.getByLabel("Assignee").fill("Ada");
  await panel.getByRole("button", { name: "Hexagon" }).click();
  const full = await until(
    "details",
    (all) =>
      topic(all, "Rivals").assignee === "Ada" && topic(all, "Rivals").shape,
  );
  assert.deepEqual((({ id, parent, ...rest }) => rest)(topic(full, "Rivals")), {
    text: "Rivals",
    symbols: ["p2", "idea"],
    note: "Who sells\nthe same?",
    remark: "Ask Ada",
    href: "https://example.com/",
    labels: ["study"],
    done: 50,
    from: "2027-05-12",
    assignee: "Ada",
    shape: "hexagon",
  });
  await shot("mind-topic");

  // A group, a sum and a connection.
  await canvas.press("Shift+ArrowDown");
  await designer.getByText("2 topics selected").waitFor();
  await act("Draw a group around");
  await panel.getByLabel("Title of the group").fill("Research");
  await panel.getByLabel("Title of the group").blur();
  await choose("Rivals");
  await canvas.press("Shift+ArrowDown");
  await act("Sum up");
  await p.keyboard.type("Done in May");
  await press("Enter");
  await choose("Buyers");
  await act("Connect to another topic");
  await choose("Main topic 1");
  const names = (all) =>
    (all.at(-1).relations ?? []).map(({ from, to }) =>
      [from, to]
        .map((id) => all.at(-1).topics.find((x) => x.id === id).text)
        .join(" > "),
    );
  await until("joined", (all) => names(all)[0] === "Buyers > Main topic 1");
  await panel.getByLabel("Words on the connection").fill("asks for");
  await panel.getByLabel("Words on the connection").blur();
  await until("parts", (all) => {
    const { areas, relations, topics } = all.at(-1);
    const sum = topics.find((x) => x.sums);
    return (
      areas?.[0].text === "Research" &&
      relations[0].text === "asks for" &&
      sum?.text === "Done in May"
    );
  });
  await shot("mind-parts");

  // Topics are cut and pasted with all they hold, and it can be undone.
  const parts = await until("parts", (all) => all.length);
  await choose("Rivals");
  await canvas.press("ControlOrMeta+x");
  await until("cut", (all) => !topic(all, "Rivals"));
  await choose("Main topic 3");
  await canvas.press("ControlOrMeta+v");
  await until("pasted", (all) => {
    const { parent, note } = topic(all, "Rivals") ?? {};
    return parent === topic(all, "Main topic 3").id && note;
  });
  await canvas.press("ControlOrMeta+z");
  await canvas.press("ControlOrMeta+z");
  await until(
    "as before",
    (all) => JSON.stringify(all) === JSON.stringify(parts),
  );

  // With the mouse: a topic is taken to another one.
  const spot = async (name) => {
    await choose(name);
    await canvas.press("F2");
    const field = designer.locator(".board-field");
    const box = await field.boundingBox();
    await field.press("Escape");
    await field.waitFor({ state: "detached" });
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const target = await spot("Main topic 2");
  const taken = await spot("Main topic 1");
  await p.mouse.move(...taken);
  await p.mouse.down();
  await p.mouse.move(target[0] - 20, target[1], { steps: 6 });
  await p.mouse.move(...target, { steps: 3 });
  await shot("mind-drag");
  await p.mouse.up();
  await until("taken", (all) => {
    const [one, two] = ["Main topic 1", "Main topic 2"].map((x) =>
      topic(all, x),
    );
    return one.parent === two.id;
  });

  // A topic becomes a ticket, and both keep the same name.
  await choose("Market");
  await panel.getByText("Ticket or feature", { exact: true }).click();
  await panel.getByRole("button", { name: "Create a ticket" }).click();
  await until("ticket", (all) => topic(all, "Market").record);
  await canvas.press("F2");
  await p.keyboard.type("Market study");
  await press("Enter");
  await shot("mind-ticket");

  // The look, and every arrangement by its name.
  await tab("Map");
  const looks = panel.getByRole("group", { name: "Arrangement" });
  for (const name of ["Roadmap, across", "Causes, right", "Grid", "Table"])
    await looks.getByRole("button", { name }).click();
  await panel.getByRole("button", { name: "Harbor" }).click();
  await panel.getByRole("button", { name: "Tapered" }).click();
  await panel.getByLabel("Number the topics").check();
  await looks.getByRole("button", { name: "To the right" }).click();
  await until("looks", ([map]) =>
    ["right", "harbor", "taper", true].every(
      (x, i) => x === [map.structure, map.theme, map.line, map.numbered][i],
    ),
  );
  // Files: what goes out comes back the same.
  const download = async (name) => {
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      panel.getByRole("button", { name, exact: true }).click(),
    ]);
    return { name: file.suggestedFilename(), path: await file.path() };
  };
  const own = lines((await until("map", (all) => all.length === 1))[0]);
  const files = [];
  for (const kind of ["XMind file", "OPML", "Markdown", "Text"]) {
    const { name, path } = await download(kind);
    files.push({ ...file(name, ""), buffer: await readFile(path) });
  }
  assert.deepEqual(
    files.map((x) => x.name),
    ["Shop.xmind", "Shop.opml", "Shop.md", "Shop.txt"],
  );
  files.push(
    file(
      "old.mm",
      '<map version="1.0.1"><node TEXT="Shop"><node TEXT="Old &amp; free" LINK="https://example.com"/></node></map>',
    ),
  );
  /** Leaves the topic, the map and the panel, and begins another map. */
  const fresh = async () => {
    await canvas.focus();
    await press("Escape", "Escape", "Escape", "Escape");
    await panel.waitFor({ state: "detached" });
    await tools.getByRole("button", { name: "Mind map" }).click();
  };
  const chooser = panel.locator('input[type="file"]');
  for (const [i, x] of files.entries()) {
    await fresh();
    await chooser.setInputFiles(x);
    const all = await until("opened " + x.name, (all) => all.length === i + 2);
    // Only XMind knows sums, for the others they are topics.
    const text =
      { "old.mm": "Shop\n Old & free", "Shop.xmind": own }[x.name] ??
      own + "\n  Done in May";
    assert.equal(lines(all.at(-1)), text, x.name);
  }
  // Broken files say so and add nothing.
  await fresh();
  await chooser.setInputFiles(file("broken.xmind", "nothing"));
  await panel.getByText("broken.xmind holds no mind map").waitFor();

  // A map of the project follows its tickets.
  await panel.getByRole("button", { name: "Map of this project" }).click();
  const project = await until(
    "project",
    (all) => all.length === files.length + 2,
  );
  assert.ok(topic(project, "Market study").record);
  await shot("mind-project");

  // Shown to others, step by step.
  await canvas.press("Escape");
  await toolbar.getByRole("button", { name: "Present" }).click();
  const show = designer.getByRole("group", { name: "Presentation" });
  await show.getByText(/^1 \//).waitFor();
  await canvas.press("ArrowRight");
  await show.getByText(/^2 \//).waitFor();
  await p.waitForTimeout(500);
  await shot("mind-presented");
  await canvas.press("Escape");
  await show.waitFor({ state: "detached" });

  // Saved, and opened again with everything.
  const before = await until("all", (all) => all.length === files.length + 2);
  await designer.getByLabel("Name", { exact: true }).fill("Shop map");
  await button("Save illustration").click();
  await designer.waitFor({ state: "detached" });
  const card = p.locator(".asset-card").filter({ hasText: "Shop map" });
  const svg = await card
    .locator("img")
    .evaluate(async ({ src }) => (await fetch(src)).text());
  for (const x of ["Who sells", "https://example.com/", "asks for", "Research"])
    assert.ok(svg.includes(x), x);
  await shot("mind-saved");
  await card.click();
  await button("Edit drawing").click();
  await canvas.waitFor();
  await shot("mind-again");
  await canvas.focus();
  await canvas.evaluate(async (board) => {
    const picture = new OffscreenCanvas(300, 200);
    picture.getContext("2d").fillRect(0, 0, 300, 200);
    const data = new DataTransfer();
    data.items.add(
      new File([await picture.convertToBlob()], "Shelf.png", {
        type: "image/png",
      }),
    );
    const init = { clipboardData: data, bubbles: true, cancelable: true };
    board.dispatchEvent(new ClipboardEvent("paste", init));
  });
  await until("pasted picture", (all) => all.at(-1)?.type === "image");
  await canvas.focus();
  await press("Delete", "PageDown", "Enter");
  await act("Details");
  await panel.getByText("Picture", { exact: true }).click();
  await panel.getByRole("button", { name: "Shelf" }).click();
  await until("picture", ([map]) => map.topics[0].image?.asset);
  await shot("mind-picture");
  // Words are centered between the lines, and can stand on them.
  await panel.getByRole("button", { name: "Text to the left" }).click();
  await until("aligned", ([map]) => map.topics[0].align === "left");
  await tab("Map");
  await panel.getByRole("button", { name: "Words on lines" }).click();
  await until("lined", ([map]) => map.lined);
  await panel.getByRole("button", { name: "Words between lines" }).click();
  await until("not lined", ([map]) => !map.lined);
  await canvas.focus();
  await press("Escape", "Delete");
  await until("again", (all) => all.length === before.length - 1);
  await button("Discard").click();
  await button("Discard my changes").click();
  await button("Edit drawing").waitFor();
  // The ticket goes again, because later checks count them.
  await p.evaluate(async () => {
    const response = await fetch("/rpc/list", { method: "POST" });
    const { items } = (await response.json()).json;
    const item = items.find(({ title }) => title === "Market study");
    await fetch("/rpc/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        json: {
          key: crypto.randomUUID(),
          item: { ...item, data: { ...item.data, Status: "Archived" } },
        },
      }),
    });
  });
  await button("Features").click();
}
