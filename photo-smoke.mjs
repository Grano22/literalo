import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  exifPart,
  gif,
  png,
  shot as taken,
  withParts,
  xmpPart,
} from "./tests/picture-files.mjs";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 200 100">
<title>Plan</title><script>window.hacked=true</script><style>.r{fill:#ff0000}</style>
<g inkscape:label="Walls"><rect class="r" width="100" height="100" onload="window.hacked=true"/><path id="door" d="M10 10h20v20z"/></g>
<g id="water"><rect x="100" width="100" height="100" fill="#0000ff"/></g>
<text x="20" y="80" font-family="Inter">Entrance</text></svg>`;

/** Starts on any page of the project Atlas and ends in its feature list. */
export async function checkPhotos(p, shot) {
  const button = (name) => p.getByRole("button", { name, exact: true });
  const library = p.locator("lit-library");
  const viewer = p.locator("lit-photo");
  const tool = (name) => viewer.getByRole("button", { name, exact: true });
  const area = viewer.locator(".photo-area");
  const back = () =>
    p.locator(".breadcrumbs:visible").getByText("Assets").click();
  const open = async (title) => {
    await library.locator(".asset-card").filter({ hasText: title }).click();
    await viewer
      .getByText("Loading the picture…")
      .waitFor({ state: "detached" });
    await viewer.locator(".viewer-panel").waitFor();
  };
  const fact = (name) =>
    viewer
      .locator(".viewer-facts dt")
      .getByText(name, { exact: true })
      .locator("xpath=../following-sibling::dd[1] | following-sibling::dd[1]")
      .first()
      .innerText();
  /** The color that is seen at a share of the area. */
  const seen = async (x, y) => {
    await p.mouse.move(0, 0);
    await p.waitForTimeout(150);
    const picture = (await area.screenshot()).toString("base64");
    return p.evaluate(
      async ([data, x, y]) => {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d");
        context.drawImage(
          image,
          -Math.floor(image.width * x),
          -Math.floor(image.height * y),
        );
        return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      },
      [picture, x, y],
    );
  };
  const like = (color, expected, message) =>
    assert.ok(
      color.every((x, i) => Math.abs(x - expected[i]) <= 12),
      `${message ?? "Color"}: ${color} instead of ${expected}`,
    );
  const slide = (name, value) =>
    viewer.getByRole("slider", { name }).evaluate((input, value) => {
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  const save = async (name) => {
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      tool(name).click(),
    ]);
    return {
      name: download.suggestedFilename(),
      bytes: readFileSync(await download.path()),
    };
  };
  const sizeOf = (bytes) =>
    p.evaluate(async (data) => {
      const image = new Image();
      image.src = "data:;base64," + data;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, bytes.toString("base64"));
  const problems = [];
  const asked = [];
  const request = (x) => asked.push(x.url());
  const listen = (message) => {
    if (["error", "warning"].includes(message.type()))
      problems.push(message.text());
  };
  p.on("request", request);
  p.on("console", listen);

  // A photo whose left half is red and whose right half is blue, with noise in
  // the lines below, which make the file larger than others may be.
  const drawn = await p.evaluate(async () => {
    const canvas = new OffscreenCanvas(3000, 2000);
    const context = canvas.getContext("2d");
    const noise = context.createImageData(3000, 1000);
    for (let i = 0; i < noise.data.length; i += 4096)
      crypto.getRandomValues(noise.data.subarray(i, i + 4096));
    for (let i = 3; i < noise.data.length; i += 4) noise.data[i] = 255;
    context.putImageData(noise, 0, 1000);
    context.fillStyle = "#c83c28";
    context.fillRect(0, 0, 1500, 1000);
    context.fillStyle = "#2850c8";
    context.fillRect(1500, 0, 1500, 1000);
    const blob = await canvas.convertToBlob({
      type: "image/jpeg",
      quality: 0.95,
    });
    const reader = new FileReader();
    await new Promise((done) => {
      reader.onload = done;
      reader.readAsDataURL(blob);
    });
    return reader.result.split(",")[1];
  });
  // Lies on its side: the camera was turned.
  const photo = withParts(
    Buffer.from(drawn, "base64"),
    exifPart(taken),
    xmpPart,
  );
  assert.ok(photo.length > 2 * 1024 * 1024);
  const dots = png({
    ...{ width: 4, height: 1, kind: 3 },
    rows: [[0, 1, 2, 3]],
    more: [
      ["PLTE", [255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]],
      ["tRNS", [255, 255, 255, 0]],
    ],
  });

  await button("Project Portfolio").click();
  await button(/^View assets/)
    .click()
    .catch(() => {});
  const files = {
    "river.jpg": photo,
    "swatch.png": dots,
    "blink.gif": gif([20, 50, 20]),
    "cottage.svg": Buffer.from(svg),
    "heavy.svg": Buffer.from(svg + " ".repeat(2.1 * 1024 * 1024)),
  };
  await p.getByLabel("Files", { exact: true }).setInputFiles(
    Object.entries(files).map(([name, buffer]) => ({
      ...{ name, buffer, mimeType: "application/octet-stream" },
    })),
  );
  await p.getByText(/Pictures and PDF have up to 50 MiB/).waitFor();
  await button("Add to assets").click();
  await library.locator(".asset-card").filter({ hasText: "cottage" }).waitFor();

  // What the file tells.
  await open("river");
  assert.equal(await fact("Resolution"), "2,000 × 3,000 px");
  assert.equal(await fact("Stored as"), "3,000 × 2,000 px");
  assert.equal(await fact("Megapixels"), "6");
  assert.equal(await fact("Aspect ratio"), "2:3");
  assert.match(await fact("Color mode"), /RGB, stored as YCbCr/);
  assert.equal(await fact("Camera"), "Literalo Test 1");
  assert.equal(await fact("Aperture"), "f/2.8");
  assert.match(await fact("Taken"), /May 4, 2026.*1:14:15/);
  await viewer.getByText("52.240000, -21.035000").waitFor();
  const map = viewer.getByRole("link", { name: "Open in OpenStreetMap" });
  assert.match(
    await map.getAttribute("href"),
    /^https:\/\/www\.openstreetmap\.org\/\?mlat=52\.24/,
  );
  assert.match(await map.getAttribute("rel"), /noopener noreferrer/);
  await viewer.locator("summary", { hasText: "XMP" }).click();
  await viewer.getByText("river, bridge").waitFor();
  await shot("photo-info");

  // It stands upright: red is above, and the noise is on the left.
  like(await seen(0.55, 0.25), [200, 60, 40], "Above");
  like(await seen(0.55, 0.75), [40, 80, 200], "Below");
  await tool("Adjust").click();
  await viewer.getByRole("img", { name: /Average brightness/ }).waitFor();
  assert.ok(await tool("Reset changes").isDisabled());
  assert.equal(
    await viewer.getByRole("slider", { name: "Gamma" }).inputValue(),
    "1",
  );
  await slide("Saturation", -1);
  const gray = await seen(0.55, 0.25);
  assert.ok(Math.max(...gray) - Math.min(...gray) < 6, String(gray));
  await tool("Original").click();
  like(await seen(0.55, 0.25), [200, 60, 40], "Original");
  await tool("Reset changes").click();
  await viewer.getByRole("checkbox", { name: "Invert colors" }).check();
  like(await seen(0.55, 0.25), [55, 195, 215], "Inverted");
  await shot("photo-adjust");
  await tool("Reset changes").click();

  // One pixel of the file is one of the screen, and it says its color.
  await tool("View").click();
  await tool("1:1").click();
  await viewer.locator(".photo-zoom").getByText("100%").waitFor();
  assert.equal(await tool("Fit").getAttribute("aria-pressed"), "false");
  await tool("Fit").click();
  await tool("Red").click();
  like(await seen(0.55, 0.25), [200, 200, 200], "Red channel");
  await tool("All colors").click();
  await tool("Thirds").click();
  await shot("photo-grid");
  await tool("No grid").click();
  await tool("↻ Right").click();
  like(await seen(0.75, 0.6), [200, 60, 40], "Turned");
  await tool("↺ Left").click();
  await tool("⥮ Flip").click();
  like(await seen(0.55, 0.75), [200, 60, 40], "Flipped");

  // The saved picture is as large as the photo, but tells nothing about it.
  const saved = await save("JPEG");
  assert.equal(saved.name, "river.jpg");
  assert.deepEqual(await sizeOf(saved.bytes), [2000, 3000]);
  for (const mark of ["Exif", "adobe", "Literalo"])
    assert.ok(photo.includes(mark) && !saved.bytes.includes(mark), mark);
  await area.focus();
  await p.keyboard.press("1");
  await p.keyboard.press("r");
  await viewer
    .locator(".viewer-hint")
    .getByText(/^\d+, \d+ · #/)
    .waitFor();
  await back();

  // Few colors, and pixels that stay sharp.
  await open("swatch");
  assert.equal(await fact("Color mode"), "Indexed, 4 colors with transparency");
  assert.equal(await viewer.locator(".photo-palette li").count(), 4);
  await tool("View").click();
  await tool("Pixels").click();
  const box = await area.boundingBox();
  await p.mouse.move(box.x + box.width / 2 - 5, box.y + box.height / 2);
  await viewer.getByText("1, 0 · #00ff00 · 0 255 0").waitFor();
  await tool("No grid").click();
  like(await seen(0.5 - 8 / box.width, 0.5), [0, 255, 0], "Second pixel");
  like(await seen(0.5 + 8 / box.width, 0.5), [0, 0, 255], "Third pixel");
  await viewer.getByLabel("Color behind the picture").fill("#ffee00");
  like(await seen(0.5 + 24 / box.width, 0.5), [255, 238, 0], "Behind");
  await back();

  // Frames play, or not, when somebody does not want movement.
  await open("blink");
  assert.match(await fact("Frames"), /^3 · 0.9 s$/);
  await tool("Frames").click();
  await tool("Next").click();
  await viewer
    .locator('button[aria-pressed="false"]', { hasText: "Play" })
    .waitFor();
  await viewer.getByRole("slider", { name: "Frame" }).fill("2");
  await viewer.getByText("This one is shown for 500 ms.").waitFor();
  like(await seen(0.5, 0.5), [0, 0, 255], "Second frame");
  await back();

  // Layers of a drawing, and nothing of it runs.
  await open("cottage");
  assert.equal(await fact("Size"), "200 × 100 px");
  assert.equal(await fact("Fonts"), "Inter");
  like(await seen(0.4, 0.55), [255, 0, 0], "Left");
  await tool("Layers").click();
  for (const name of ["Walls", "water", "Entrance"])
    await viewer.locator(".photo-point", { hasText: name }).waitFor();
  await tool("Show water").click();
  const light = await seen(0.75, 0.55);
  assert.ok(Math.min(...light) > 200, `Hidden: ${light}`);
  await tool("Show everything").click();
  await tool("Inside of Walls").click();
  await viewer.locator(".photo-point", { hasText: "door" }).click();
  const pale = await seen(0.75, 0.55);
  assert.ok(pale[0] > 150, `Stepped back: ${pale}`);
  await shot("photo-layers");
  await viewer.locator(".photo-point", { hasText: "door" }).click();
  like(await seen(0.75, 0.55), [0, 0, 255], "Everything again");
  assert.equal(await p.evaluate(() => window.hacked), undefined);
  await tool("View").click();
  assert.deepEqual(await sizeOf((await save("PNG")).bytes), [2048, 1024]);

  await p.setViewportSize({ width: 390, height: 844 });
  await shot("photo-phone");
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.setViewportSize({ width: 1280, height: 900 });

  // Nobody else hears about a photo.
  const { origin } = new URL(p.url());
  assert.deepEqual(
    asked.filter((x) => /^https?:/.test(x) && !x.startsWith(origin)),
    [],
  );
  p.off("console", listen);
  p.off("request", request);
  assert.deepEqual(problems, []);
  await button("Features").click();
}
