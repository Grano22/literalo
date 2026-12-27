import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
/** Starts on any page of the project Atlas and ends in its feature list. */
export async function checkDrawing(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const toolbar = designer.getByRole("toolbar", { name: "Selection" });
  const tools = designer.getByRole("toolbar", { name: "Tools" });
  const use = (name) => tools.getByRole("button", { name, exact: true });
  const act = (name) => toolbar.getByRole("button", { name, exact: true });
  const chosen = designer.locator(".board-note .chosen");
  const note = designer.locator(".board-note");
  const field = designer.getByLabel("Text of the object");
  const until = async (what, check) => {
    for (let i = 0; ; i++) {
      if (await check()) return;
      assert.ok(i < 60, what);
      await p.waitForTimeout(50);
    }
  };
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  /** Steps through the objects with the keyboard, as without a screen. */
  const names = async () => {
    await canvas.focus();
    await p.keyboard.press("v");
    await p.keyboard.press("Escape");
    const found = [];
    for (let total = 1; found.length < total;) {
      await p.keyboard.press("PageDown");
      const place = new RegExp(`· ${found.length + 1} of`);
      await chosen.filter({ hasText: place }).waitFor();
      const [name, rest] = (await chosen.innerText()).split(" · ");
      total = Number(rest.split(" of ")[1]);
      found.push(name);
    }
    return found;
  };
  const expectNames = async (...expected) => {
    let found;
    await until("the objects " + expected.join(), async () => {
      found = await names();
      return found.join() === expected.join();
    }).catch((e) => {
      throw Error(e.message + ", found " + found);
    });
  };
  /** How the board looks at a point: red, green, blue and how solid. */
  const pixel = (x, y) =>
    p.evaluate(
      async ([x, y]) => {
        // Changes are painted with the next frame.
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
        const canvas = document.querySelector(".board-stage canvas");
        const by = canvas.width / canvas.clientWidth;
        const { data } = canvas
          .getContext("2d")
          .getImageData(x * by - 4, y * by - 4, 9, 9);
        const at = [...data.keys()]
          .filter((i) => i % 4 === 3)
          .sort((a, b) => data[b] - data[a])[0];
        return [...data.slice(at - 3, at + 1)];
      },
      [x, y],
    );
  const ink = async (x, y) => (await pixel(x, y))[3];
  const at = async ([x, y]) => {
    const box = await canvas.boundingBox();
    return [box.x + x, box.y + y];
  };
  const draw = async (...points) => {
    const { x, y } = await canvas.boundingBox();
    await p.mouse.move(x + points[0][0], y + points[0][1]);
    await p.mouse.down();
    for (const point of points)
      await p.mouse.move(x + point[0], y + point[1], { steps: 2 });
    await p.mouse.up();
  };
  const click = async (x, y) => p.mouse.click(...(await at([x, y])));
  const round = (cx, cy, r) =>
    Array.from({ length: 41 }, (_, i) => {
      const angle = (i / 39) * Math.PI * 2;
      const off = r + 4 * Math.sin(angle * 3);
      return [cx + off * Math.cos(angle), cy + off * Math.sin(angle)];
    });
  const zigzag = [...Array(9).keys()].map((i) => [
    900 + i * 14,
    i % 2 ? 90 : 130,
  ]);

  await button("Project Portfolio").click();
  await p.getByRole("button", { name: /^View assets/ }).click();
  await button("Add illustration").click();
  await canvas.waitFor();
  assert.match(new URL(p.url()).pathname, /\/assets\/new$/);
  assert.deepEqual(await p.locator(".breadcrumbs:visible li").allInnerTexts(), [
    "Projects",
    "Atlas",
    "Assets",
    "New illustration",
  ]);

  // The pen is ready. Drawings become figures, and arrows hold on to them.
  await draw(...round(450, 200, 80));
  assert.equal(await ink(530, 200), 255, "the finished line is on the board");
  await note.getByText("Corrected to Ellipse").waitFor();
  await draw([640, 130], [820, 134], [818, 270], [642, 266], [641, 131]);
  await note.getByText("Corrected to Rectangle").waitFor();
  await draw([536, 200], [580, 199], [634, 201]);
  await draw([612, 182], [636, 201], [610, 220]);
  await note.getByText("Corrected to Arrow").waitFor();
  await draw(...zigzag);
  await note.getByText("Your drawing stays").waitFor();
  await shot("designer-pen");
  await expectNames("Ellipse", "Rectangle", "Connector", "Free drawing");

  // Much later, a click selects the drawing and its correction changes.
  await click(450, 160);
  await chosen.getByText("Ellipse · 1 of 4").waitFor();
  await act("Ellipse").click();
  await toolbar.getByText("Similar to your drawing").waitFor();
  assert.equal(await act("Ellipse").count(), 3, "the button and two lists");
  await shot("designer-correction");
  await toolbar
    .getByRole("button", { name: "Hexagon", exact: true })
    .last()
    .click();
  await chosen.getByText("Hexagon · 1 of 4").waitFor();
  await act("Hexagon").click();
  await act("Show my drawing").click();
  await chosen.getByText("Free drawing · 1 of 4").waitFor();
  await act("Free drawing").click();
  await act("Ellipse").first().click();
  await chosen.getByText("Ellipse · 1 of 4").waitFor();

  // Moving an object takes the connector along.
  await act("Fill").click();
  await act("Light Blue").click();
  assert.deepEqual(await pixel(450, 160), [191, 224, 255, 255]);
  assert.equal(await ink(590, 200), 255);
  await draw([450, 170], [450, 200], [450, 420]);
  assert.equal(await ink(450, 160), 0, "the ellipse left");
  assert.deepEqual(await pixel(450, 400), [191, 224, 255, 255]);
  assert.equal(await ink(590, 200), 0, "the connector followed");

  // A frame around objects selects them, and they change together.
  await click(1040, 560);
  await draw([350, 100], [500, 300], [860, 560]);
  await chosen.getByText("3 objects selected").waitFor();
  await p.keyboard.press(mod + "+d");
  await chosen.getByText("3 objects selected").waitFor();
  await expectNames(
    ...["Ellipse", "Rectangle", "Connector", "Free drawing"],
    ...["Ellipse", "Rectangle", "Connector"],
  );
  await p.keyboard.press(mod + "+z");
  await expectNames("Ellipse", "Rectangle", "Connector", "Free drawing");
  await click(450, 420);
  await p.keyboard.down("Shift");
  await click(730, 270);
  await p.keyboard.up("Shift");
  await chosen.getByText("2 objects selected").waitFor();
  await act("Align").click();
  await act("Align middles").click();
  assert.equal(await ink(450, 505), 0, "the ellipse moved up");
  await p.keyboard.press(mod + "+z");
  await p.keyboard.press(mod + "+a");
  await chosen.getByText("4 objects selected").waitFor();
  await p.keyboard.press(mod + "+c");
  await p.keyboard.press(mod + "+v");
  await until("the copies are selected", async () =>
    (await chosen.innerText()).startsWith("4 objects"),
  );
  await p.keyboard.press("Delete");
  await expectNames("Ellipse", "Rectangle", "Connector", "Free drawing");

  // Shapes, notes and text, written in place.
  await p.mouse.dblclick(...(await at([730, 200])));
  await field.fill("Orders <db>");
  await p.keyboard.press("Escape");
  await chosen.getByText("Rectangle “Orders <db>”").waitFor();
  await use("Sticky note").click();
  await click(1000, 330);
  await field.fill("Ask the team about the size of an order");
  await click(1040, 600);
  assert.deepEqual(await pixel(930, 250), [255, 241, 161, 255]);
  await use("Shape").click();
  await button("Cylinder").click();
  await draw([640, 420], [700, 480], [780, 560]);
  await chosen.getByText("Cylinder · 6 of 6").waitFor();
  await use("Connector").click();
  await draw([730, 266], [720, 330], [710, 440]);
  await chosen.getByText("Connector · 7 of 7").waitFor();
  await use("Frame").click();
  await draw([600, 60], [700, 300], [1110, 600]);
  await chosen.getByText("Frame 1 · 1 of 8").waitFor();
  await shot("designer");
  const all = [
    ...["Frame 1", "Ellipse", "Rectangle “Orders <db>”", "Connector"],
    ...[
      "Free drawing",
      "Sticky note “Ask the team about the size of an order”",
    ],
    ...["Cylinder", "Connector"],
  ];
  await expectNames(...all);

  // The view moves and zooms without changing the drawing.
  await p.mouse.move(...(await at([1000, 300])));
  await p.mouse.wheel(0, 100);
  await until("panned", async () => (await ink(450, 320)) === 255);
  await p.keyboard.down("Control");
  await p.mouse.wheel(0, -60);
  await p.keyboard.up("Control");
  await until("zoomed", async () => !(await button("100%").count()));
  await button("Fit everything").click();
  await shot("designer-fit");

  await p.reload();
  await designer.getByText("Your unsaved drawing is back.").waitFor();
  await expectNames(...all);

  // A format shows its boundary, and the picture ends there.
  const format = designer.getByRole("combobox", { name: "Format" });
  assert.equal(await format.inputValue(), "");
  await format.selectOption("Diagram");
  await shot("designer-format");
  await button("Save illustration").click();
  await designer.getByText("Enter a name to save").waitFor();
  await designer.getByLabel("Name", { exact: true }).fill("Order flow");
  await button("Save illustration").click();
  await p.getByText("Saved Order flow.").waitFor();
  const card = p.locator(".asset-card").filter({ hasText: "Order flow" });
  await card.getByText("Own work").waitFor();
  const natural = await card.locator("img").evaluate(async (img) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  assert.deepEqual(natural, [1600, 900]);
  await card.click();
  await shot("illustration");

  // It opens again, and even now the correction can change.
  const page = p.locator("lit-asset");
  const picture = () => downloaded(p, page);
  const old = await picture();
  await button("Edit drawing").click();
  await expectNames(...all);
  assert.equal(await format.inputValue(), "Diagram");
  await format.selectOption("");
  await canvas.focus();
  await p.keyboard.press("Escape");
  await p.keyboard.press("PageDown");
  await p.keyboard.press("PageDown");
  await act("Ellipse").click();
  await act("Show my drawing").click();
  await chosen.getByText("Free drawing · 2 of 8").waitFor();
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Delete");
  all.splice(1, 1);
  await expectNames(...all);
  await button("Save illustration").click();
  await button("Edit drawing").waitFor();
  assert.notEqual(await picture(), old);
  await button("Edit drawing").click();
  await expectNames(...all);
  const size = p.viewportSize();
  await p.setViewportSize({ width: 375, height: 700 });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await shot("designer-phone");
  await p.setViewportSize(size);
  await canvas.focus();
  await p.keyboard.press("PageDown");
  await p.keyboard.press("Delete");
  await button("Discard").click();
  await button("Discard my changes").click();
  await button("Edit drawing").waitFor();
  await button("Features").click();
}

/** Arranges objects by hand. Starts and ends like the check above. */
export async function checkArranging(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const toolbar = designer.getByRole("toolbar", { name: "Selection" });
  const tools = designer.getByRole("toolbar", { name: "Tools" });
  const use = (name) => tools.getByRole("button", { name, exact: true });
  const act = (name) => toolbar.getByRole("button", { name, exact: true });
  const chosen = designer.locator(".board-note .chosen");
  await button("Project Portfolio").click();
  await p.getByRole("button", { name: /^View assets/ }).click();
  await button("Add illustration").click();
  await canvas.waitFor();
  const { x, y, width, height } = await canvas.boundingBox();
  /** The kept draft tells exactly where everything is. */
  const pieces = () =>
    p.evaluate(() => {
      const key = Object.keys(sessionStorage).find((x) =>
        x.startsWith("literalo-drawing-"),
      );
      return JSON.parse(sessionStorage.getItem(key) ?? '{"pieces":[]}').pieces;
    });
  const until = async (what, check) => {
    let found;
    for (let i = 0; i < 40; i++) {
      found = await pieces();
      if (check(found)) return found;
      await p.waitForTimeout(50);
    }
    throw Error(what + ": " + JSON.stringify(found));
  };
  const drag = async (...points) => {
    await p.mouse.move(x + points[0][0], y + points[0][1]);
    await p.mouse.down();
    for (const point of points.slice(1))
      await p.mouse.move(x + point[0], y + point[1], { steps: 4 });
    await p.mouse.up();
  };
  const click = (a, b) => p.mouse.click(x + a, y + b);
  const near = (a, b, by = 1.5) => Math.abs(a - b) <= by;
  // The middle of the window is zero on an empty board.
  const [left, top] = [width / 2, height / 2];
  const mod = process.platform === "darwin" ? "Meta" : "Control";

  await use("Shape").click();
  await button("Rounded rectangle").click();
  await drag([400, 200], [500, 260]);
  await chosen.getByText("Rounded rectangle · 1 of 1").waitFor();
  await until("drawn", ([a]) => a && near(a.width, 100) && near(a.height, 60));
  // A corner resizes, and the round handle beside a corner turns.
  await drag([500, 260], [540, 330], [600, 320]);
  await until("resized", ([a]) => near(a.width, 200) && near(a.height, 120));
  await drag([386, 334], [370, 240], [426, 146]);
  let [box] = await until("turned", ([a]) => a.angle === 90);
  assert.ok(near(box.x + left, 400) && near(box.y + top, 200));
  await p.keyboard.press(mod + "+z");
  await until("turned back", ([a]) => !a.angle);

  // Alt pulls a copy out, and Shift keeps the direction.
  await p.keyboard.down("Alt");
  await p.mouse.move(x + 500, y + 260);
  await p.mouse.down();
  await p.keyboard.down("Shift");
  await p.mouse.move(x + 790, y + 275, { steps: 5 });
  await p.mouse.up();
  await p.keyboard.up("Shift");
  await p.keyboard.up("Alt");
  let all = await until("copied", (all) => all.length === 2);
  assert.equal(all[0].y, all[1].y);
  assert.ok(near(Math.abs(all[0].x - all[1].x), 290));

  // The dot at a side pulls out a connector.
  await click(500, 230);
  await drag([622, 260], [650, 270], [700, 262]);
  await chosen.getByText("Connector · 3 of 3").waitFor();
  await until(
    "connected",
    (all) => all[2]?.from.side === 1 && all[2].to.piece && all[2].to.side === 3,
  );

  // A frame takes along what lies in it, and a lock keeps its place.
  await use("Frame").click();
  await drag([360, 140], [800, 300], [940, 380]);
  await chosen.getByText("Frame 1 · 1 of 4").waitFor();
  const before = await until("framed", (all) => all.length === 4);
  await drag([500, 140], [520, 200], [560, 240]);
  all = await until("moved", (all) => near(all[0].y - before[0].y, 100));
  for (const i of [1, 2]) {
    assert.ok(near(all[i].x - before[i].x, all[0].x - before[0].x, 0.1));
    assert.ok(near(all[i].y - before[i].y, all[0].y - before[0].y, 0.1));
  }
  await act("Lock").click();
  await drag([560, 240], [600, 300]);
  await button("Unlock").waitFor();
  assert.deepEqual((await pieces())[1], all[1]);
  await button("Unlock").click();
  await p.keyboard.press("Escape");

  // Groups are selected as one.
  await click(560, 350);
  await p.keyboard.down("Shift");
  await click(850, 350);
  await p.keyboard.up("Shift");
  await chosen.getByText("2 objects selected").waitFor();
  await act("Group").click();
  await p.keyboard.press("Escape");
  await click(560, 350);
  await chosen.getByText("2 objects selected").waitFor();
  await act("Ungroup").click();
  await p.keyboard.press("Escape");

  // The grid pulls what is drawn, once this is switched on.
  await button("Grid").click();
  await designer.getByRole("button", { name: "Lines", exact: true }).click();
  await designer.getByLabel("Snap to the grid").check();
  await p.keyboard.press("Escape");
  await use("Shape").click();
  await drag([407, 511], [460, 560], [493, 588]);
  all = await until("on the grid", (all) => all.length === 5);
  box = all[4];
  for (const value of [box.x, box.y, box.width, box.height])
    assert.ok(Math.abs(value % 20) < 0.01, "on the grid: " + value);
  await button("Grid").click();
  await designer.getByLabel("Snap to the grid").uncheck();
  await p.keyboard.press("Escape");

  // The highlighter is never corrected.
  await use("Pen").click();
  await button("Highlighter").click();
  await drag([600, 540], [700, 541], [800, 540]);
  await p.waitForTimeout(800);
  await until("marked", (all) => all[5]?.soft && !all[5].figure);
  await shot("designer-arranged");
  await button("Pen").last().click();

  // Two fingers zoom and do not draw.
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, ...points) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([a, b], id) => ({ x: x + a, y: y + b, id })),
    });
  await touch("touchStart", [600, 300]);
  await touch("touchStart", [600, 300], [700, 300]);
  for (let i = 1; i < 6; i++)
    await touch("touchMove", [600 - i * 10, 300], [700 + i * 10, 300]);
  await touch("touchEnd");
  await button("200%").waitFor();
  assert.equal((await pieces()).length, 6);

  // What is inserted or chosen can be written at once.
  const writing = designer.locator("textarea:focus");
  await use("Sticky note").click();
  await button("Insert in the middle").click();
  await writing.waitFor();
  await p.keyboard.type("Ask first");
  await p.keyboard.press("Escape");
  await chosen.getByText("Sticky note “Ask first” · 7 of 7").waitFor();
  await act("Write").click();
  await writing.waitFor();
  await p.keyboard.type("Ask later");
  await p.keyboard.press("Escape");
  await chosen.getByText("Sticky note “Ask later”").waitFor();
  await until("written", (all) => all[6]?.text === "Ask later");
  // The eraser takes whole objects, here the note in the middle.
  await use("Eraser").click();
  await click(left, top);
  await until("erased", (all) => all.length === 6);
  await p.keyboard.press(mod + "+z");
  await until("one step back", (all) => all[6]?.text === "Ask later");
  await p.keyboard.press(mod + "+z");
  await p.keyboard.press(mod + "+z");
  await until("the note is gone", (all) => all.length === 6);

  // The board comes back after leaving.
  await button("Fit everything").click();
  await use("Select").click();
  await p.keyboard.press(mod + "+a");
  await chosen.getByText("6 objects selected").waitFor();
  await p.keyboard.press("Delete");
  await until("empty", (all) => !all.length);
  await p.keyboard.press(mod + "+z");
  await until("all back", (all) => all.length === 6);
  await p.locator(".breadcrumbs:visible").getByText("Assets").click();
  await button("Add illustration").click();
  await designer.getByText("Your unsaved drawing is back.").waitFor();
  await button("Discard").click();
  await button("Discard my changes").click();
  await button("Add illustration").waitFor();
  await button("Features").click();
}

/** Works without a pointer, and corrects several drawings at once. */
export async function checkKeys(p) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const toolbar = designer.getByRole("toolbar", { name: "Selection" });
  const act = (name) => toolbar.getByRole("button", { name, exact: true });
  const tools = designer.getByRole("toolbar", { name: "Tools" });
  const chosen = designer.locator(".board-note .chosen");
  const writing = designer.locator("textarea:focus");
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  const press = async (...keys) => {
    for (const key of keys) await p.keyboard.press(key);
  };
  await button("Project Portfolio").click();
  await p.getByRole("button", { name: /^View assets/ }).click();
  await button("Add illustration").click();
  await canvas.waitFor();
  const { x, y } = await canvas.boundingBox();
  const until = async (what, check) => {
    let found;
    for (let i = 0; i < 40; i++) {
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
    throw Error(what + ": " + JSON.stringify(found));
  };
  const near = (a, b) => Math.abs(a - b) < 1.5;

  // Three shapes, placed, named, turned and spread by keys alone.
  await canvas.focus();
  for (const name of ["One", "Two", "Three"]) {
    await press("s", "Enter", "Enter");
    await writing.waitFor();
    await p.keyboard.type(name);
    await press("Escape");
    if (name === "One") for (let i = 0; i < 30; i++) await press("ArrowLeft");
    if (name === "Two") for (let i = 0; i < 10; i++) await press("ArrowLeft");
  }
  await press(".", ".");
  await until("turned", (all) => all[2]?.angle === 30);
  await press(",", ",");
  await until("level", (all) => all[2] && !all[2].angle);
  await press(mod + "+a");
  await chosen.getByText("3 objects selected").waitFor();
  await act("Align").press("Enter");
  await button("Same gaps across").press("Enter");
  await button("Align middles").press("Enter");
  let all = await until(
    "spread",
    ([a, b, c]) => near(b.x - a.x, c.x - b.x) && near(a.y, c.y),
  );
  assert.deepEqual(
    all.map(({ text }) => text),
    ["One", "Two", "Three"],
  );
  await press("Escape", "Escape");

  // Two chosen objects are connected, and the connector gets a word.
  await press("PageDown", "Shift+PageDown");
  await chosen.getByText("2 objects selected").waitFor();
  await act("Connect").press("Enter");
  await chosen.getByText("Connector · 4 of 4").waitFor();
  await act("Curved").press("Enter");
  await canvas.focus();
  await press("Enter");
  await writing.waitFor();
  await p.keyboard.type("calls");
  await press("Escape");
  await until(
    "connected",
    ([, , , link]) =>
      link?.from.piece &&
      link.to.piece &&
      link.route === "curved" &&
      link.text === "calls",
  );
  await press("Escape");

  // The view moves by arrows, the space key, the hand and the overview.
  const picture = () =>
    canvas.evaluate((c) => c.previousElementSibling.toDataURL());
  const moved = async (what, run) => {
    const before = await picture();
    await run();
    for (let i = 0; i < 40; i++) {
      if ((await picture()) !== before) return;
      await p.waitForTimeout(50);
    }
    throw Error("The view stays: " + what);
  };
  const pull = async () => {
    await p.mouse.move(x + 600, y + 620);
    await p.mouse.down();
    await p.mouse.move(x + 640, y + 580, { steps: 4 });
    await p.mouse.up();
  };
  await moved("arrows", () => press("ArrowDown", "ArrowDown"));
  await moved("space", async () => {
    await p.keyboard.down(" ");
    await pull();
    await p.keyboard.up(" ");
  });
  await moved("hand", async () => {
    await press("h");
    await pull();
  });
  await moved("overview", () =>
    designer.locator(".board-map").click({ position: { x: 20, y: 20 } }),
  );
  await until("nothing changed", (all) => all.length === 4);

  // A frame of a usual size is listed, and the list leads back to it.
  await tools.getByRole("button", { name: "Frame", exact: true }).click();
  await designer.getByRole("button", { name: /^Icon\b/ }).click();
  await until("framed", (all) => all[0].width === 512);
  await press("Escape");
  for (let i = 0; i < 9; i++) await press("ArrowRight");
  await tools.getByRole("button", { name: "Frame", exact: true }).click();
  await moved("jump", () => button("Frame 1").click());
  await canvas.focus();
  await press(mod + "+a", "Delete");
  await until("empty", (all) => !all.length);

  // Drawn without correction, then corrected together.
  await press(mod + "+0", "p");
  await designer.getByLabel("Turn drawings into figures").uncheck();
  for (const left of [450, 700]) {
    const at = (i) => [
      x + left + 60 + 60 * Math.cos(i / 5),
      y + 350 + 58 * Math.sin(i / 5),
    ];
    await p.mouse.move(...at(0));
    await p.mouse.down();
    for (let i = 1; i <= 32; i++) await p.mouse.move(...at(i));
    await p.mouse.up();
  }
  all = await until("drawn", (all) => all.length === 2);
  assert.ok(all.every((x) => x.ink && !x.figure));
  await press("v", mod + "+a");
  await act("Correct each").click();
  all = await until("corrected", (all) => all.every((x) => x.figure));
  assert.equal(all.length, 2);
  assert.ok(all.every((x) => x.figure === "Shapes/Ellipse" && x.ink));

  await button("Discard").click();
  await button("Discard my changes").click();
  await button("Add illustration").waitFor();
  await button("Features").click();
}

/** Adds many notes from copied text and tears notes off a stack. */
export async function checkNotes(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const toolbar = designer.getByRole("toolbar", { name: "Selection" });
  const act = (name) => toolbar.getByRole("button", { name, exact: true });
  const tools = designer.getByRole("toolbar", { name: "Tools" });
  const use = (name) => tools.getByRole("button", { name, exact: true });
  const dialog = designer.getByRole("dialog");
  const inside = (name) => dialog.getByRole("button", { name, exact: true });
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  await button("Project Portfolio").click();
  await p.getByRole("button", { name: /^View assets/ }).click();
  await button("Add illustration").click();
  await canvas.waitFor();
  const { x, y, width, height } = await canvas.boundingBox();
  const [left, top] = [x + width / 2, y + height / 2];
  const until = async (what, check) => {
    let found;
    for (let i = 0; i < 40; i++) {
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
    throw Error(what + ": " + JSON.stringify(found));
  };

  // Several lines that are pasted with this tool offer several notes.
  await use("Sticky note").click();
  await canvas.focus();
  await p.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "- Zażółć gęślą jaźń\n- Ask Anna\n- Pay");
    const event = { clipboardData: data, bubbles: true, cancelable: true };
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", event));
  });
  await dialog.getByText("Zażółć gęślą jaźń", { exact: true }).waitFor();
  assert.equal(
    await inside("Bullet points").getAttribute("aria-pressed"),
    "true",
  );
  await inside("New lines").click();
  await dialog.getByText("- Pay", { exact: true }).waitFor();
  await inside("Own separator").click();
  await dialog.getByRole("textbox", { name: "Own separator" }).fill("- ");
  await dialog.getByLabel("Mixed colors").check();
  await inside("Add 3 notes").click();
  await dialog.waitFor({ state: "detached" });
  let all = await until("three notes", (all) => all.length === 3);
  assert.deepEqual(
    all.map((x) => x.text),
    ["Zażółć gęślą jaźń", "Ask Anna", "Pay"],
  );
  assert.equal(new Set(all.map((x) => x.fill)).size, 3);

  // They are labelled, signed, grouped and clustered, each in one step.
  const undo = () => p.keyboard.press(mod + "+z");
  await act("Labels").click();
  await p.getByRole("textbox", { name: "Labels" }).fill("Ryzyko");
  await p.keyboard.press("Enter");
  await until("labels", (all) =>
    all.every((x) => x.labels?.[0].text === "Ryzyko"),
  );
  await act("Show the author").click();
  await until("authors", (all) => all.every((x) => x.author && x.signed));
  await act("Cluster").click();
  const clusters = designer.locator("lit-cluster-fields");
  await clusters.getByRole("button", { name: "Color", exact: true }).click();
  await until(
    "clusters",
    (all) => all.filter((x) => x.type === "frame").length === 3,
  );
  await designer.getByText(/^3 clusters: /).waitFor();
  await shot("board-clusters");
  await undo();
  await until("no frames", (all) => all.length === 3);
  await act("Align").click();
  await act("Align left").click();
  await until("aligned", (all) => new Set(all.map((x) => x.x)).size === 1);
  await undo();
  await act("Group").click();
  await until("grouped", ([one]) => one.group);
  await act("Ungroup").click();
  await until("ungrouped", ([one]) => !one.group);
  for (let i = 0; i < 4; i++) await undo();
  await until("as before", ([one]) => one && !one.labels && !one.signed);

  // All three get another font, which is also measured.
  await act("Font").click();
  await button("Text at the top").click();
  await until("text at the top", (all) =>
    all.some((x) => x.vertical === "top"),
  );
  await button("Text halfway down").click();
  await act("Kalam").click();
  await act("Bold").click();
  await until("font", (all) => all.every((x) => x.font === "Kalam" && x.bold));
  assert.ok(
    await p.evaluate(() => document.fonts.check("700 20px Kalam", "Zażółć")),
  );
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  // Font, bold, both places of the text, and the notes themselves.
  for (let i = 0; i < 5; i++) await p.keyboard.press(mod + "+z");
  await until("one step took all", (all) => !all.length);

  // A stack gives them one after another.
  await use("Sticky note").click();
  await button("Add many…").click();
  await dialog
    .getByRole("textbox", { name: "Text of the notes" })
    .fill("First\nSecond\nThird");
  await inside("New lines").click();
  await inside("As a stack").click();
  await inside("Add 3 notes").click();
  await until(
    "stack",
    ([pad]) => pad?.type === "pad" && pad.notes.length === 2,
  );
  await p.keyboard.press("Escape");
  const pull = async (...points) => {
    await p.mouse.move(left + 60, top + 60);
    await p.mouse.down();
    for (const [a, b] of points)
      await p.mouse.move(left + 60 + a, top + 60 + b, { steps: 5 });
  };
  // Let go too early, and the note lies back.
  await pull([-30, -30], [-60, -40]);
  await shot("designer-peel");
  await p.mouse.up();
  await p.waitForTimeout(300);
  await pull([-60, -60], [-240, -40]);
  await p.mouse.up();
  all = await until("torn", (all) => all.length === 2);
  const [pad, note] = ["pad", "note"].map((t) => all.find((x) => x.type === t));
  assert.equal(note.text, "First");
  assert.equal(pad.text, "Second");
  assert.ok(Math.abs(note.x - (pad.x - 240)) < 8);
  // The strip moves the whole stack.
  await p.mouse.move(left, top - 80);
  await p.mouse.down();
  await p.mouse.move(left, top - 180, { steps: 5 });
  await p.mouse.up();
  await until("moved", (all) => {
    const now = all.find((x) => x.type === "pad");
    return Math.abs(now.y - pad.y + 100) < 8 && all.length === 2;
  });
  // The rest comes by a button and by the keyboard, and the stack is gone.
  await act("Take the next note").click();
  await until("second", (all) => all.length === 3);
  await canvas.focus();
  await p.keyboard.press("Shift+Enter");
  all = await until("empty", (all) => all.every((x) => x.type === "note"));
  assert.deepEqual(all.map((x) => x.text).sort(), ["First", "Second", "Third"]);

  // Everyone can react. What waits for the board is sent when it is saved.
  await p.keyboard.press(mod + "+a");
  await act("React").click();
  await act("👍").click();
  await designer.getByRole("button", { name: "👍 1", exact: true }).waitFor();
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  const lowest = all.reduce((a, b) => (a.y > b.y ? a : b));
  await p.mouse.click(
    left + lowest.x + 12,
    top + lowest.y + lowest.height + 18,
  );
  await shot("board-reactions");

  // The saved picture carries its handwriting.
  await designer.getByLabel("Name", { exact: true }).fill("Ideas");
  await button("Save illustration").click();
  await p.getByText("Saved Ideas.").waitFor();
  const objects = await p.evaluate(async () => {
    const answer = await fetch("/rpc/list", { method: "POST", body: "{}" });
    const { items } = (await answer.json()).json;
    const board = items.find((x) => x.title === "Ideas" && x.file);
    return board.reactions.map((x) => x.object);
  });
  assert.equal(objects.length, 2);
  assert.ok(!objects.includes(lowest.id));
  const card = p.locator(".asset-card").filter({ hasText: "Ideas" });
  const svg = await card
    .locator("img")
    .evaluate(async ({ src }) => (await fetch(src)).text());
  assert.match(svg, /@font-face\{font-family:'Kalam';font-weight:700/);
  assert.match(svg, /font-family="'Kalam', cursive" font-weight="700"/);
  await shot("designer-notes");
  await button("Features").click();
}

/** Finds icons and components, places and connects them, and saves them. */
export async function checkIcons(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const panel = designer.locator("lit-icon-panel");
  const part = (name) => panel.getByRole("button", { name, exact: true });
  const find = panel.getByRole("searchbox", { name: "Search" });
  const toolbar = designer.getByRole("toolbar", { name: "Selection" });
  const act = (name) => toolbar.getByRole("button", { name, exact: true });
  await button("Project Portfolio").click();
  await p.getByRole("button", { name: /^View assets/ }).click();
  await button("Add illustration").click();
  await canvas.waitFor();
  const { x, y, width, height } = await canvas.boundingBox();
  const [left, top] = [x + width / 2, y + height / 2];
  const until = async (what, check) => {
    let found;
    for (let i = 0; i < 40; i++) {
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
    throw Error(what + ": " + JSON.stringify(found));
  };
  await designer
    .getByRole("toolbar", { name: "Tools" })
    .getByRole("button", { name: "Icons and components", exact: true })
    .click();
  await part("Load balancer").locator("img").waitFor();
  await shot("designer-parts");

  // By dragging, by a click on the board, and by the keyboard.
  await part("Load balancer").dragTo(canvas, {
    targetPosition: { x: width / 2 - 200, y: height / 2 },
  });
  let [one] = await until("dragged", (all) => all.length === 1);
  assert.equal(one.text, "Load balancer");
  assert.equal(one.icon, "lucide:split");
  await panel.getByRole("combobox", { name: "Library" }).selectOption("AWS");
  await find.fill("lamb");
  await part("Lambda").click();
  await p.mouse.click(left, top);
  await until("clicked", (all) => all[1]?.icon === "logos:aws-lambda");
  // The caption of the next ones is chosen first, that of others later.
  await panel.getByRole("combobox", { name: "Library" }).selectOption("");
  await find.fill("server-sent");
  await panel.getByRole("button", { name: "Top", exact: true }).click();
  await panel.getByText("Ribbon", { exact: true }).click();
  await panel.getByRole("button", { name: "Green", exact: true }).click();
  await part("SSE").focus();
  await p.keyboard.press("Enter");
  const sse = (all) => all.find((x) => x.text === "SSE");
  await until("caption", (all) => {
    const { ribbon, above } = sse(all) ?? {};
    return ribbon === "#087568" && above;
  });
  await act("Caption").click();
  await toolbar.getByRole("button", { name: "Bottom", exact: true }).click();
  await until("caption below", (all) => !sse(all).above);
  const shown = toolbar.getByRole("checkbox", { name: "Show the caption" });
  await shown.uncheck();
  await until("no caption", (all) => sse(all).bare);
  await shown.check();
  await toolbar.getByRole("button", { name: "Blue", exact: true }).click();
  await until("other ribbon", (all) => sse(all).ribbon === "#1f5fbf");
  await shot("designer-captions");
  await toolbar.getByRole("button", { name: "Delete", exact: true }).click();
  await until("removed", (all) => all.length === 2);
  await panel.getByText("Ribbon", { exact: true }).click();
  await panel.getByRole("button", { name: "No ribbon", exact: true }).click();
  await panel.getByRole("combobox", { name: "Library" }).selectOption("");
  await find.fill("bigquery");
  await part("BigQuery").focus();
  await p.keyboard.press("Enter");
  const all = await until("inserted", (all) => all.length === 3);
  assert.equal(all[2].icon, "simple-icons:googlebigquery");
  await panel.getByRole("button", { name: "Icons", exact: true }).click();
  await find.fill("rocket");
  await part("rocket").first().locator("img").waitFor();
  await part("rocket").first().click();
  await p.mouse.click(left - 200, top + 180);
  await act("Color").click();
  await toolbar.getByRole("button", { name: "Red", exact: true }).click();
  await until("colored", (all) => all[3]?.color === "#b3263f" && !all[3].text);
  await find.fill("no such icon");
  await panel.getByText("Nothing has this name.").waitFor();

  // Connectors attach, and labels can be written.
  await canvas.focus();
  await p.keyboard.press("Escape");
  await p.keyboard.press("l");
  await p.mouse.move(left - 200, top);
  await p.mouse.down();
  await p.mouse.move(left - 100, top, { steps: 4 });
  await p.mouse.move(left, top, { steps: 4 });
  await p.mouse.up();
  await until("connected", (all) => {
    const link = all.find((x) => x.type === "link");
    return link?.from.piece === all[0].id && link.to.piece === all[1].id;
  });
  await p.keyboard.press("Escape");
  await p.mouse.dblclick(left, top);
  await designer.locator("textarea:focus").fill("Resize pictures");
  await p.keyboard.press("Escape");
  await until("label", (all) => all.some((x) => x.text === "Resize pictures"));
  await shot("designer-icons");

  // The picture brings its icons along.
  await designer.getByLabel("Name", { exact: true }).fill("Services");
  await button("Save illustration").click();
  await p.getByText("Saved Services.").waitFor();
  const card = p.locator(".asset-card").filter({ hasText: "Services" });
  const svg = await card.locator("img").evaluate(async (img) => {
    await img.decode();
    return (await fetch(img.src)).text();
  });
  assert.match(svg, /fill="#c8511b"|#c8511b/);
  assert.doesNotMatch(svg, /\/library\//);
  await shot("icons-saved");
  const licenses = await p.evaluate(async () =>
    (await fetch("/library/licenses.txt")).text(),
  );
  for (const name of ["lucide", "tabler", "ph", "simple-icons", "logos"])
    assert.match(licenses, RegExp("@iconify-json/" + name + "\\b"));
  await button("Features").click();
}

/** Fills a table with keys and arranges it with the pointer. */
export async function checkTables(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const panel = designer.getByRole("region", { name: "Table" });
  const toolbar = designer.getByRole("toolbar", { name: "Selection" });
  const act = (name) => toolbar.getByRole("button", { name, exact: true });
  await button("Project Portfolio").click();
  await p.getByRole("button", { name: /^View assets/ }).click();
  await button("Add illustration").click();
  await canvas.waitFor();
  const box = await canvas.boundingBox();
  const [left, top] = [box.x + box.width / 2, box.y + box.height / 2];
  const read = async () => {
    const pieces = await p.evaluate(() => {
      const key = Object.keys(sessionStorage).find((x) =>
        x.startsWith("literalo-drawing-"),
      );
      return JSON.parse(sessionStorage.getItem(key) ?? '{"pieces":[]}').pieces;
    });
    return pieces.at(-1);
  };
  /** The words of all cells, with a line for each row. */
  const wordsOf = (table) =>
    table.rows
      .map(({ cells }) => cells.map((x) => x.text ?? x).join(","))
      .join("/");
  const until = async (what, check) => {
    let found;
    for (let i = 0; i < 40; i++) {
      found = await read();
      if (found && check(found)) return found;
      await p.waitForTimeout(50);
    }
    throw Error(what + ": " + JSON.stringify(found));
  };
  const says = (words) => until(words, (x) => wordsOf(x) === words);
  const drag = async (from, to) => {
    await p.mouse.move(...from);
    await p.mouse.down();
    await p.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
    await p.mouse.move(...to, { steps: 3 });
    await p.mouse.up();
  };

  // With a size, and then it is filled like a spreadsheet.
  await canvas.press("d");
  await panel.getByLabel("Columns").fill("3");
  await panel.getByLabel("Rows").fill("4");
  await button("Insert table").click();
  await designer.getByRole("status").getByText("Row 1, column 1").waitFor();
  for (const word of ["Name", "Job", "Age", "Ada", "Math", "36", "Lin"]) {
    await p.keyboard.type(word);
    await p.keyboard.press("Tab");
  }
  await p.keyboard.type("Music");
  await p.keyboard.press("Enter");
  await p.keyboard.press("ArrowLeft");
  await p.keyboard.type("Bo");
  await p.keyboard.press("Enter");
  let table = await says("Name,Job,Age/Ada,Math,36/Lin,Music,/Bo,,");
  await shot("designer-table");

  // Rows and columns are dragged by their bars. The header stays.
  const high = table.height / 4;
  let at = (x, y) => [left + table.x + x, top + table.y + y];
  await drag(at(-12, high * 1.5), at(-12, high * 3.8));
  await says("Name,Job,Age/Lin,Music,/Bo,,/Ada,Math,36");
  await drag(at(table.width - 40, -12), at(20, -12));
  await says("Age,Name,Job/,Lin,Music/,Bo,/36,Ada,Math");
  // A double click on a bar only chooses, and does not begin a text.
  await p.mouse.dblclick(...at(-12, high * 1.5));
  assert.equal(await designer.locator("textarea.board-field").count(), 0);
  // A plus between two bars, and the bars at the end.
  await p.mouse.click(...at(-12, high * 2));
  await until("row between", (x) => x.rows.length === 5);
  await p.mouse.click(...at(table.width + 14, high));
  table = await until("column at the end", (x) => x.columns.length === 4);
  await p.mouse.dblclick(...at(table.columns[0].width, high * 1.5));
  const fits = (x) => x.columns[0].width < table.columns[0].width;
  table = await until("as wide as its text", fits);
  const border = table.columns[0].width;
  await drag(at(border, high * 1.5), at(border + 60, high * 1.5));
  await until("wider", (x) => x.columns[0].width === border + 60);

  // The menus know rows, columns and cells.
  await p.mouse.click(...at(border + 90, high * 1.5));
  await act("Row").click();
  await act("Strong line below").click();
  await until("strong line", (x) => x.rows[1].rule);
  await act("Row").click();
  await act("Insert a subheader above").click();
  await designer.locator("textarea:focus").fill("People");
  await p.keyboard.press("Enter");
  await until("subheader", (x) => x.rows[1].sub && x.rows[2].rule);
  // It has all columns until they are merged, in even groups only.
  const middle = (row, column) => {
    const before = table.columns.slice(0, column);
    const start = before.reduce((sum, x) => sum + x.width, column && 60);
    return at(start + 20, high * (row + 0.5));
  };
  await p.mouse.click(...middle(1, 0));
  for (let i = 0; i < 2; i++) await p.keyboard.press("Shift+ArrowRight");
  await act("Merge").click();
  await designer.getByText("A subheader is merged in even groups").waitFor();
  await p.keyboard.press("Shift+ArrowRight");
  await act("Merge").click();
  await until("title", (x) => x.rows[1].cells[0].across === 4);
  // Other cells are merged freely, and a row less makes them smaller.
  await p.mouse.click(...middle(2, 1));
  for (let i = 0; i < 2; i++) await p.keyboard.press("Shift+ArrowDown");
  await act("Merge").click();
  await until("merged", (x) => x.rows[2].cells[1].down === 3);
  const status = designer.getByRole("status");
  await status.getByText("Row 3, column 2: Lin").waitFor();
  await shot("designer-table-merged");
  await p.mouse.click(...at(-12, high * 2.5));
  await p.keyboard.press("Delete");
  await until("smaller", (x) => x.rows[2].cells[1].down === 2);
  await p.keyboard.press("ControlOrMeta+z");
  await until("whole again", (x) => x.rows[2].cells[1].down === 3);
  await p.mouse.click(...middle(2, 1));
  await act("Split").click();
  await until("split", (x) => !x.rows[2].cells[1].down);
  await p.mouse.click(...middle(2, 0));
  await act("Column").click();
  await act("Sort A to Z").click();
  await act("Fill").click();
  await act("Light Pink").click();
  // Text is set for cells, and for columns with all their cells.
  await act("Text").click();
  await act("Bold").click();
  await act("Underlined").click();
  await act("Text at the top").click();
  const some = (check) => (x) => x.rows.some((row) => row.cells.some(check));
  await until(
    "own look",
    some((x) => x.bold && x.fill && x.underline && x.vertical === "top"),
  );
  await toolbar.getByLabel("Font").selectOption("Caveat");
  await toolbar.getByLabel("Size").fill("22");
  await toolbar.getByLabel("Size").press("Enter");
  await until(
    "own letters",
    some((x) => x.font === "Caveat" && x.size === 22),
  );
  await shot("designer-table-text");
  await act("Same text as the table").click();
  await until(
    "same text",
    some((x) => x.fill && !x.font && !x.bold),
  );
  await act("Text").click();
  await p.keyboard.type("Ada wrote the first program for a machine");
  await p.keyboard.press("Enter");
  const wrapped = (
    await until(
      "long",
      some((x) => /^Ada w/.test(x.text ?? x)),
    )
  ).height;
  // The whole table trims, and one column does something else.
  await panel.locator("summary").getByText("Text", { exact: true }).click();
  await panel.getByLabel("Long text").selectOption("trim");
  await panel.getByRole("button", { name: "Text halfway down" }).click();
  await until("trimmed", (x) => x.long === "trim" && x.height < wrapped);
  await p.keyboard.press("ArrowUp");
  await shot("designer-table-trim");
  // All words are there while they are written.
  await p.keyboard.press("Enter");
  const field = designer.locator("textarea.board-field");
  assert.match(await field.inputValue(), /machine$/);
  await shot("designer-table-write");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await panel.getByRole("button", { name: "Odd rows", exact: true }).click();
  await panel.getByRole("button", { name: "Light", exact: true }).click();
  await until("striped", (x) => x.banded === "odd" && x.headLook === "light");
  await shot("designer-table-style");

  // Copied cells become a table.
  await canvas.focus();
  await p.keyboard.press("Escape");
  await p.evaluate(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "City\tPeople\nOslo\t700000");
    const event = { clipboardData, bubbles: true, cancelable: true };
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", event));
  });
  await says("City,People/Oslo,700000");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Delete");
  await until("removed", (x) => x.rows[0].cells[0] === "Age");

  await designer.getByLabel("Name", { exact: true }).fill("Team");
  await button("Save illustration").click();
  await p.getByText("Saved Team.").waitFor();
  const card = p.locator(".asset-card").filter({ hasText: "Team" });
  const svg = await card.locator("img").evaluate(async (img) => {
    await img.decode();
    return (await fetch(img.src)).text();
  });
  assert.match(svg, />People</);
  await shot("table-saved");
  await button("Features").click();
}

/** Brings pictures onto the board in every way, and keeps them in the file. */
export async function checkImages(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const panel = designer.locator("lit-image-panel");
  await button("Project Portfolio").click();
  await p.getByRole("button", { name: /^View assets/ }).click();
  await button("Add illustration").click();
  await canvas.waitFor();
  const { width, height } = await canvas.boundingBox();
  const low = height - 110;
  const until = async (what, check) => {
    let found;
    for (let i = 0; i < 60; i++) {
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
    throw Error(what + ": " + JSON.stringify(found));
  };
  /** Gives a painted file to the board, as the browser does. */
  const give = (event, name, color, w, h, at) =>
    p.evaluate(
      async ({ event, name, color, w, h, at }) => {
        const picture = new OffscreenCanvas(w, h);
        const context = picture.getContext("2d");
        context.fillStyle = color;
        context.fillRect(0, 0, w, h);
        context.fillStyle = "white";
        context.fillRect(w / 4, h / 4, w / 2, h / 2);
        const data = new DataTransfer();
        const blob = await picture.convertToBlob();
        data.items.add(
          name.endsWith(".png")
            ? new File([blob], name, { type: "image/png" })
            : new File(["Notes"], name, { type: "text/plain" }),
        );
        const init = { bubbles: true, cancelable: true };
        const target = document.querySelector("lit-designer canvas[tabindex]");
        target.focus();
        const { left, top } = target.getBoundingClientRect();
        target.dispatchEvent(
          event === "paste"
            ? new ClipboardEvent("paste", { ...init, clipboardData: data })
            : new DragEvent("drop", {
                ...init,
                dataTransfer: data,
                clientX: left + at[0],
                clientY: top + at[1],
              }),
        );
      },
      { event, name, color, w, h, at },
    );
  await give("paste", "Login.png", "#1f5fbf", 1200, 800);
  let [one] = await until("pasted", (all) => all.length === 1);
  assert.deepEqual([one.type, one.width, one.height], ["image", 480, 320]);
  await give("drop", "Logo.png", "#b3263f", 100, 100, [420, low]);
  const [, two] = await until("dropped", (all) => all.length === 2);
  assert.equal(two.width, 100);
  await give("drop", "Notes.mmd", "", 1, 1, [420, low]);
  await designer.getByText("Notes.mmd · This is not a picture.").waitFor();

  // An address is fetched by the server, which is not reached here.
  const body = await p.evaluate(async () => {
    const picture = new OffscreenCanvas(60, 40);
    picture.getContext("2d").fillRect(0, 0, 60, 40);
    const blob = await picture.convertToBlob();
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  await p.route("**/assets/fetch", (route) =>
    route.fulfill({
      body: Buffer.from(body),
      headers: { "X-File-Name": "Team.png", "Content-Type": "image/png" },
    }),
  );
  const tools = designer.getByRole("toolbar", { name: "Tools" });
  await tools.getByRole("button", { name: "Images and PDF", exact: true }).click();
  await panel
    .getByLabel("Address of the picture")
    .fill("https://example.com/Team.png");
  await panel.getByRole("button", { name: "Fetch", exact: true }).click();
  await until("fetched", (all) => all.length === 3);
  await p.unroute("**/assets/fetch");
  // The list offers all of them again.
  await panel
    .getByRole("button", { name: "Logo", exact: true })
    .dragTo(canvas, { targetPosition: { x: width - 200, y: height - 330 } });
  const all = await until("dragged", (all) => all.length === 4);
  assert.equal(all[3].asset, two.asset);

  // A caption, and a corner that keeps the proportions.
  const { x, y } = await canvas.boundingBox();
  await canvas.focus();
  await p.keyboard.press("Escape");
  await p.mouse.dblclick(x + 420, y + low);
  await designer.locator("textarea:focus").fill("New logo");
  await p.keyboard.press("Escape");
  await until("caption", (all) => all[1].text === "New logo");
  await p.mouse.move(x + 470, y + low + 50);
  await p.mouse.down();
  await p.mouse.move(x + 520, y + low + 60, { steps: 4 });
  await p.mouse.up();
  await until("larger", ([, x]) => x.width > 130 && x.width === x.height);
  await shot("designer-images");

  await designer.getByLabel("Name", { exact: true }).fill("Collage");
  await button("Save illustration").click();
  await p.getByText("Saved Collage.").waitFor();
  const card = (name) => p.locator(".asset-card").filter({ hasText: name });
  const read = () =>
    card("Collage")
      .locator("img")
      .evaluate(async (img) => {
        await img.decode();
        return (await fetch(img.src)).text();
      });
  const svg = await read();
  assert.equal(svg.match(/<image /g).length, 3);
  assert.equal(svg.match(/<use /g).length, 4);
  assert.doesNotMatch(svg, /href="(?!#|data:)/);
  await shot("images-saved");

  // Without its asset, the picture still comes from the file.
  await card("Logo").click();
  await button("Delete asset…").click();
  await button("Delete asset").click();
  await p.getByText("Deleted Logo.").waitFor();
  await card("Collage").click();
  await button("Edit drawing").click();
  await canvas.waitFor();
  await canvas.focus();
  await p.keyboard.press("ControlOrMeta+a");
  await p.keyboard.press("ArrowUp");
  await until("opened", (all) => all.length === 4);
  await shot("images-again");
  await button("Save illustration").click();
  await button("Edit drawing").waitFor();
  const again = await downloaded(p, p.locator("lit-asset"));
  // What is small already is not compressed again.
  const logo = RegExp(`picture-${two.asset}"[^>]*href="([^"]+)`);
  assert.equal(again.match(logo)[1], svg.match(logo)[1]);
  await button("Features").click();
}

/** Adds interface components, which the browser draws as HTML in canvas. */
export async function checkComponents(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const panel = designer.locator("lit-ui-panel");
  const toolbar = designer.getByRole("toolbar", { name: "Selection" });
  const add = (name) => panel.getByRole("button", { name, exact: true });
  const open = async () => {
    await button("Project Portfolio").click();
    await p.getByRole("button", { name: /^View assets/ }).click();
    await button("Add illustration").click();
    await canvas.waitFor();
    await designer
      .getByRole("toolbar", { name: "Tools" })
      .getByRole("button", { name: "Interface components", exact: true })
      .click();
  };
  const until = async (what, check) => {
    let found;
    for (let i = 0; i < 60; i++) {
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
    throw Error(what + ": " + JSON.stringify(found));
  };
  /** The color of the board at a place, counted from its middle. */
  const color = (x, y) =>
    p.evaluate(
      ([x, y]) => {
        const base = document.querySelector(".board-stage canvas");
        const by = base.width / base.clientWidth;
        const at = [base.width / 2 + x * by, base.height / 2 + y * by];
        const context = base.getContext("2d");
        return [...context.getImageData(...at, 1, 1).data].slice(0, 3).join();
      },
      [x, y],
    );
  const colored = async (what, x, y, wanted) => {
    for (let i = 0; i < 60; i++) {
      if ((await color(x, y)) === wanted) return;
      await p.waitForTimeout(50);
    }
    throw Error(what + ": " + (await color(x, y)));
  };
  await open();
  await add("Tooltip").waitFor();
  const names = await panel
    .getByRole("button")
    .evaluateAll((all) => all.map((x) => x.ariaLabel));
  assert.ok(names.length >= 36);
  await shot("designer-ui");
  await panel.getByRole("searchbox", { name: "Search" }).fill("danger");
  await add("Dangerous button").click();
  await until("added", ([x]) => x?.component === "danger" && x.width === 120);
  await colored("drawn", -50, 0, "220,38,38");
  // The browser lays it out again, so its words stay in the middle.
  await toolbar.getByRole("button", { name: "Delete", exact: true }).click();
  await panel.getByRole("searchbox", { name: "Search" }).fill("table");
  await add("Table").focus();
  await p.keyboard.press("Enter");
  await until("table", ([x]) => x?.component === "table");
  await canvas.focus();
  await p.keyboard.press("Enter");
  const field = designer.getByLabel("Text of the object");
  await field.fill("Name | <b>Role</b>\nAnna | Admin & owner");
  await p.keyboard.press("Escape");
  await until("words", ([x]) => x.text.startsWith("Name | <b>"));
  await toolbar.getByRole("button", { name: "Dark", exact: true }).click();
  await until("dark", ([x]) => x.dark === true);
  await colored("dark", -220, 60, "24,24,27");
  await shot("designer-component");

  // The words stay words in the saved picture.
  await designer.getByLabel("Name", { exact: true }).fill("Screen");
  await button("Save illustration").click();
  await p.getByText("Saved Screen.").waitFor();
  const card = p.locator(".asset-card").filter({ hasText: "Screen" });
  const svg = await card.locator("img").evaluate(async (img) => {
    await img.decode();
    return (await fetch(img.src)).text();
  });
  assert.match(svg, /<foreignObject/);
  assert.match(svg, /&#60;b&#62;Role/);
  assert.doesNotMatch(svg, /<b>|<script/);
  await shot("ui-saved");

  // Browsers without HTML in canvas draw the same in another way.
  await p.evaluate(() => {
    delete HTMLCanvasElement.prototype.content;
  });
  await open();
  await add("Dangerous button").click();
  await colored("drawn in another way", -50, 0, "220,38,38");
  assert.equal(await designer.locator(".ui-stage").count(), 0);
  await shot("designer-ui-other");
  await designer.getByRole("button", { name: "Discard", exact: true }).click();
  await button("Discard my changes").click();
  await button("Features").click();
  // The page gets its abilities back for what follows.
  await p.reload();
}

export async function checkCards(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const tools = designer.getByRole("toolbar", { name: "Tools" });
  const toolbar = designer.getByRole("toolbar", { name: "Selection" });
  const panel = designer.locator("lit-card-panel");
  const form = p.getByRole("dialog", { name: "Card" });
  const inForm = (name) => form.getByRole("button", { name, exact: true });
  const until = async (what, check) => {
    let found;
    for (let i = 0; i < 60; i++) {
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
    throw Error(what + ": " + JSON.stringify(found));
  };
  const save = async () => {
    await inForm("Save card").click();
    await form.waitFor({ state: "detached" });
  };
  const project = p.url().split("/")[4];
  await button("Project Portfolio").click();
  await p.getByRole("button", { name: /^View assets/ }).click();
  await button("Add illustration").click();
  await canvas.waitFor();

  // A card of its own, with every field.
  await canvas.focus();
  await p.keyboard.press("c");
  await panel.waitFor();
  await panel.getByRole("button", { name: "Card", exact: true }).click();
  await shot("designer-cards");
  await panel.getByRole("button", { name: "Insert in the middle" }).click();
  await form.getByLabel("Title").fill("Launch <b>party</b>");
  await form.getByLabel("Text", { exact: true }).fill("Invite & feed everyone");
  await form.getByLabel("Status").fill("Planned");
  await form.getByLabel("From").fill("2027-05-12");
  await form.getByLabel("To", { exact: true }).fill("2027-05-01");
  await form.getByText("This is before the start.").waitFor();
  assert.ok(await inForm("Save card").isDisabled());
  await form.getByLabel("To", { exact: true }).fill("2027-06-03");
  await form.getByLabel("Assignee").fill("Ada Lovelace");
  await form.getByLabel("Owner").fill("Platform team");
  await form.getByRole("button", { name: "Red", exact: true }).click();
  await form.getByLabel("Labels").fill("Urgent");
  await p.keyboard.press("Enter");
  await form.getByRole("button", { name: "Green", exact: true }).click();
  await form.getByLabel("Labels").fill("Fun");
  await p.keyboard.press("Enter");
  await form.getByLabel("Tags").fill("launch, 2027");
  await form.getByLabel("Link").fill("javascript:alert(1)");
  await p.keyboard.press("Tab");
  await form.getByText("Enter a web address").waitFor();
  assert.ok(await inForm("Save card").isDisabled());
  await form.getByLabel("Link").fill("example.com/party");
  await shot("card-form");
  await save();
  const [custom] = await until("custom card", ([x]) => x?.tags);
  assert.equal(custom.href, "https://example.com/party");
  assert.deepEqual(custom.labels, [
    { text: "Urgent", color: "red" },
    { text: "Fun", color: "green" },
  ]);
  assert.deepEqual(custom.tags, ["launch", "2027"]);
  assert.ok(custom.height > 180, "grows with what it holds");
  assert.equal(custom.record, undefined);

  // Fill and border.
  await toolbar.getByRole("button", { name: "Fill", exact: true }).click();
  await toolbar.getByRole("button", { name: "Light Yellow" }).click();
  await toolbar.getByRole("button", { name: "Border", exact: true }).click();
  await toolbar.getByRole("button", { name: "Dashed", exact: true }).click();
  await toolbar.getByRole("button", { name: "Red", exact: true }).click();
  await until(
    "border",
    ([x]) =>
      x.fill === "#fff1a1" &&
      x.dash === "dashed" &&
      x.color === "#b3263f" &&
      x.stroke === 1.5,
  );
  await toolbar.getByRole("button", { name: "Border", exact: true }).click();

  // The sign on the card opens the link, and so does the toolbar.
  await p
    .context()
    .route("https://example.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "There" }),
    );
  const [page] = await Promise.all([
    p.context().waitForEvent("page"),
    toolbar.getByRole("link", { name: "Open link" }).click(),
  ]);
  assert.equal(page.url(), "https://example.com/party");
  assert.equal(await page.evaluate(() => window.opener), null);
  await page.close();
  await canvas.focus();
  await p.keyboard.press("Escape");
  await p.keyboard.press("Shift+Digit1");
  const zoomed = await designer.locator(".zoom-value").textContent();
  const scale = parseFloat(zoomed) / 100;
  const area = await canvas.boundingBox();
  const sign = {
    x: area.width / 2 + (custom.width / 2 - 14) * scale,
    y: area.height / 2 - (custom.height / 2 - 14) * scale,
  };
  const [again] = await Promise.all([
    p.context().waitForEvent("page"),
    canvas.click({ position: sign }),
  ]);
  assert.equal(again.url(), "https://example.com/party");
  await again.close();

  // A story becomes a ticket, and follows it.
  await tools.getByRole("button", { name: "Card", exact: true }).click();
  await panel.getByRole("button", { name: "Story", exact: true }).click();
  await panel.getByRole("button", { name: "Insert in the middle" }).click();
  await form.getByLabel("Title").fill("Guests can reply");
  assert.equal(await form.getByLabel("Status").inputValue(), "Draft");
  await form.getByLabel("Ticket").selectOption({ label: "Create a new one" });
  await save();
  const [, story] = await until("story", (all) => all[1]?.record);
  const ticket = () =>
    p.evaluate(async (id) => {
      const response = await fetch("/rpc/list", { method: "POST" });
      const { json } = await response.json();
      return json.items.find((x) => x.id === id);
    }, story.record);
  assert.equal((await ticket()).title, "Guests can reply");
  assert.equal((await ticket()).parent, project);
  await toolbar.getByRole("button", { name: "Edit card" }).click();
  await form.getByLabel("Status").selectOption("Review");
  assert.ok(!(await form.getByLabel("Title").isEditable()));
  await save();
  assert.equal((await ticket()).data.Status, "Review");
  // Somebody else renames the ticket.
  const now = await ticket();
  await p.evaluate(
    async (item) => {
      await fetch("/rpc/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ json: { key: crypto.randomUUID(), item } }),
      });
    },
    { ...now, title: "Guests answer invitations" },
  );
  await designer.locator(".chosen", { hasText: "Guests answer" }).waitFor();
  const path = await toolbar
    .getByRole("link", { name: "Open its page" })
    .getAttribute("href");
  assert.equal(path, `/projects/${project}/tickets/${story.record}`);

  // Tickets come from a list as well.
  await tools.getByRole("button", { name: "Card", exact: true }).click();
  await panel.getByRole("searchbox").fill("guests answer");
  await panel.locator(".board-list button").first().click();
  const [, , third] = await until(
    "from the list",
    (all) => all[2]?.record === story.record,
  );
  assert.equal(third.text, "Guests answer invitations");
  // What changes on the card changes the ticket, and the other card with it.
  await toolbar.getByRole("button", { name: "Edit card" }).click();
  await form.getByText("Connected", { exact: true }).waitFor();
  await form.getByLabel("Assignee").fill("Grace Hopper");
  await form.getByLabel("From").fill("2027-05-12");
  await form.getByLabel("Tags").fill("guests");
  await save();
  const { data } = await ticket();
  assert.deepEqual(
    [data.Assignee, data.From, data.Tags, data.Status],
    ["Grace Hopper", "2027-05-12", "guests", "Review"],
  );
  // The other card got more to say, so it is higher now.
  await until("grown", (all) => all[1].height > story.height);
  // A detached card keeps its values, and leaves the ticket alone.
  await toolbar.getByRole("button", { name: "Detach", exact: true }).click();
  await until(
    "detached",
    (all) => !all[2].record && all[2].assignee === "Grace Hopper",
  );
  await toolbar.getByRole("button", { name: "Edit card" }).click();
  await form.getByLabel("Title").fill("On its own");
  await save();
  await until("its own title", (all) => all[2].text === "On its own");
  assert.equal((await ticket()).title, "Guests answer invitations");

  // Sticky notes take links and borders too.
  await tools.getByRole("button", { name: "Sticky note", exact: true }).click();
  await designer.getByRole("button", { name: "Insert in the middle" }).click();
  await designer.getByLabel("Text of the object").fill("Read this");
  await p.keyboard.press("Escape");
  await toolbar.getByRole("button", { name: "Link", exact: true }).click();
  await toolbar.getByLabel("Web address").fill("data:text/html,hi");
  await p.keyboard.press("Enter");
  await toolbar.getByText("Enter a web address").waitFor();
  await toolbar.getByLabel("Web address").fill("https://example.com/a?b=1&c=2");
  await p.keyboard.press("Enter");
  await toolbar.getByRole("button", { name: "Border", exact: true }).click();
  await toolbar.getByRole("button", { name: "Thick", exact: true }).click();
  await until(
    "note",
    (all) => all[3]?.href?.endsWith("?b=1&c=2") && all[3].stroke === 12,
  );
  await toolbar.getByRole("button", { name: "No border", exact: true }).click();
  await until("no border", (all) => all[3].stroke === undefined);
  await toolbar.getByRole("button", { name: "Dotted", exact: true }).click();
  await until("dotted", (all) => all[3].dash === "dotted" && all[3].stroke);
  await canvas.focus();
  await p.keyboard.press("Escape");
  await p.keyboard.press("Shift+Digit1");
  await p.waitForTimeout(400);
  await shot("designer-cards-all");

  await designer.getByLabel("Name", { exact: true }).fill("Plan");
  await button("Save illustration").click();
  await p.getByText("Saved Plan.").waitFor();
  const saved = p.locator(".asset-card").filter({ hasText: "Plan" });
  const svg = await saved.locator("img").evaluate(async (img) => {
    await img.decode();
    return (await fetch(img.src)).text();
  });
  assert.match(svg, /&#60;b&#62;party/);
  assert.match(svg, /Guests answer invitations/);
  assert.match(svg, /href="https:\/\/example.com\/a\?b=1&amp;c=2"/);
  assert.doesNotMatch(svg, /javascript:|<script/);
  await shot("cards-saved");
  await button("Features").click();
}

/** The file of the asset that is open. */
async function downloaded(p, page) {
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  return readFileSync(await download.path(), "utf8");
}
