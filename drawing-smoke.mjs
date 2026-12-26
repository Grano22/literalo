import assert from "node:assert/strict";
/** Starts on any page of the project Atlas and ends in its feature list. */
export async function checkDrawing(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const designer = p.locator("lit-designer");
  const canvas = designer.getByRole("application", { name: "Drawing area" });
  const chosen = designer.locator(".designer-note .chosen");
  /** Steps through the shapes with the keyboard, as without a screen. */
  const names = async () => {
    await button("Select").click();
    await canvas.focus();
    const found = [];
    for (let total = 1; found.length < total;) {
      await p.keyboard.press("PageDown");
      const place = new RegExp(`· ${found.length + 1} of`);
      if (!(await chosen.count()) && !(await button("Clear").isEnabled()))
        return [];
      await chosen.filter({ hasText: place }).waitFor();
      const [name, rest] = (await chosen.innerText()).split(" · ");
      total = Number(rest.split(" of ")[1]);
      found.push(name);
    }
    return found;
  };
  const choose = async (name) => {
    await button("Select").click();
    await canvas.focus();
    for (let i = 0; i < 20; i++) {
      await p.keyboard.press("PageDown");
      await p.waitForTimeout(40);
      if ((await chosen.innerText()).startsWith(name)) return;
    }
    throw Error(name + " was not found");
  };
  /** How dark the paper is at a point, from 0 to 255. */
  const ink = (x, y) =>
    p.evaluate(
      async ([x, y]) => {
        // Changes are painted with the next frame.
        for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
        const canvas = document.querySelector(".paper canvas");
        const scale = canvas.width / 1200;
        const { data } = canvas
          .getContext("2d")
          .getImageData(x * scale - 3, y * scale - 3, 7, 7);
        return Math.max(...data.filter((_, i) => i % 4 === 3));
      },
      [x, y],
    );
  const expectNames = async (...expected) => {
    for (let i = 0; ; i++) {
      const found = await names();
      if (found.join() === expected.join()) return;
      assert.ok(i < 60, found.join() + " should be " + expected.join());
      await p.waitForTimeout(50);
    }
  };
  const note = designer.locator(".designer-note");
  /** Draws through points of the paper, which is 1200 wide. */
  const draw = async (...points) => {
    const box = await canvas.boundingBox();
    const at = ([x, y]) => [
      box.x + (x / 1200) * box.width,
      box.y + (y / 800) * box.height,
    ];
    await p.mouse.move(...at(points[0]));
    await p.mouse.down();
    for (const point of points) await p.mouse.move(...at(point));
    await p.mouse.up();
  };
  const round = (cx, cy, r) =>
    Array.from({ length: 41 }, (_, i) => {
      const angle = (i / 39) * Math.PI * 2;
      const off = r + 6 * Math.sin(angle * 3);
      return [cx + off * Math.cos(angle), cy + off * Math.sin(angle)];
    });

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

  // The pen is ready, and the drawing becomes a figure after a pause.
  await draw(...round(250, 220, 110));
  assert.equal(await ink(361, 220), 255, "the finished line is on the paper");
  await note.getByText("Corrected to Ellipse").waitFor();
  await button("Keep my drawing").click();
  await expectNames("Free drawing");
  await button("Undo").click();
  await expectNames("Ellipse");
  await button("Pen").click();
  await designer.getByRole("combobox", { name: "Fill" }).selectOption("0.2");
  await designer.getByRole("radio", { name: "Blue" }).check();
  await draw([500, 120], [760, 128], [752, 330], [506, 322], [502, 124]);
  await note.getByText("Corrected to Rectangle").waitFor();
  await draw([372, 224], [430, 222], [488, 226]);
  await draw([462, 200], [490, 226], [464, 250]);
  await note.getByText("Corrected to Arrow").waitFor();
  await expectNames("Ellipse", "Rectangle", "Arrow");
  await button("Pen").click();

  // Letters only after they are enabled, and one by one.
  await designer.locator("summary").filter({ hasText: "Shapes" }).click();
  await designer.locator("summary").filter({ hasText: "Capitals" }).click();
  await button("Enable all").first().click();
  await draw([150, 480], [152, 640]);
  await draw([240, 482], [238, 642]);
  await draw([150, 560], [240, 558]);
  await draw([300, 480], [302, 640], [390, 642]);
  await expectNames("Ellipse", "Rectangle", "Arrow", "H", "L");
  await button("Pen").click();
  // A scribble stays.
  await draw(
    ...Array.from({ length: 60 }, (_, i) => [
      760 + ((i * 97) % 211),
      480 + ((i * 61) % 173),
    ]),
  );
  await p.waitForTimeout(900);
  assert.equal((await names()).at(-1), "Free drawing");
  await button("Undo").click();
  await expectNames("Ellipse", "Rectangle", "Arrow", "H", "L");
  await shot("designer");

  await p.reload();
  await designer.getByText("Your unsaved drawing is back.").waitFor();
  await expectNames("Ellipse", "Rectangle", "Arrow", "H", "L");

  // Everything also works without a pointer.
  await designer.getByRole("combobox", { name: "Figure" }).selectOption({
    value: "Shapes/Cylinder",
  });
  await button("Insert").press("Enter");
  await chosen.getByText("Cylinder · 6 of 6").waitFor();
  assert.ok(await canvas.evaluate((e) => e === document.activeElement));
  assert.equal(await ink(528, 400), 255);
  for (let i = 0; i < 30; i++) await p.keyboard.press("ArrowRight");
  await p.keyboard.press("+");
  await p.waitForTimeout(60);
  assert.equal(await ink(528, 400), 0, "the old place is clean");
  assert.equal(await ink(828, 400), 255, "each key moved it");
  await button("Text").click();
  await designer.getByLabel("Text to place").fill("Orders <db>");
  await designer.getByLabel("Text to place").press("Enter");
  await expectNames(
    ...["Ellipse", "Rectangle", "Arrow", "H", "L", "Cylinder", "Orders <db>"],
  );
  await choose("H");
  await p.keyboard.press("Delete");
  await expectNames(
    ...["Ellipse", "Rectangle", "Arrow", "L", "Cylinder", "Orders <db>"],
  );

  // Dragging moves a shape, here by its light inside.
  assert.equal(await ink(630, 124), 255);
  await draw([630, 230], [640, 250], [690, 290]);
  await p.waitForTimeout(60);
  assert.ok((await ink(520, 124)) < 60, "the rectangle left");
  assert.equal(await ink(690, 184), 255, "and arrived");

  await button("Save illustration").click();
  await designer.getByText("Enter a name to save").waitFor();
  await designer.getByLabel("Name", { exact: true }).fill("Order flow");
  await button("Save illustration").click();
  await p.getByText("Saved Order flow.").waitFor();
  const card = p.locator(".asset-card").filter({ hasText: "Order flow" });
  await card.getByText("Own work").waitFor();
  await card.locator("img").evaluate((img) => img.decode());
  await card.click();
  await shot("illustration");

  // It opens again with all its shapes.
  const page = p.locator("lit-asset");
  const picture = () => page.locator("lit-preview img").getAttribute("src");
  const old = await picture();
  await button("Edit drawing").click();
  await expectNames(
    ...["Ellipse", "Rectangle", "Arrow", "L", "Cylinder", "Orders <db>"],
  );
  await button("Eraser").click();
  await draw([630, 402]);
  await expectNames("Ellipse", "Rectangle", "Arrow", "L", "Cylinder");
  await button("Save illustration").click();
  await button("Edit drawing").waitFor();
  assert.notEqual(await picture(), old);
  await button("Edit drawing").click();
  await expectNames("Ellipse", "Rectangle", "Arrow", "L", "Cylinder");
  const size = p.viewportSize();
  await p.setViewportSize({ width: 375, height: 700 });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await shot("designer-phone");
  await p.setViewportSize(size);
  await p.keyboard.press("Delete");
  await button("Discard").click();
  await button("Discard my changes").click();
  await button("Edit drawing").waitFor();
  await button("Features").click();
}
