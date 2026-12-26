// Prepares the fonts and icons that the board offers, so browsers get them from Literalo
// and never from another site. Runs before every build.
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { fonts } from "../features/workspace/web/drawing/fonts.ts";
import { iconSets, perFile } from "../features/workspace/web/drawing/icons.ts";

const target = "public/library/";
rmSync(target, { recursive: true, force: true });
mkdirSync(target + "fonts", { recursive: true });
const notices = [];
const warranty = `

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const terms = {
  MIT:
    `

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to use,
copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.` + warranty,
  ISC:
    `

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.` + warranty,
  "CC0-1.0": `

Dedicated to the public domain under CC0 1.0:
https://creativecommons.org/publicdomain/zero/1.0/
Names and logos remain trademarks of their owners.`,
};
function notice(name) {
  const from = "node_modules/" + name + "/";
  const { version, license } = JSON.parse(readFileSync(from + "package.json"));
  let text = "";
  try {
    text = readFileSync(from + "LICENSE", "utf8").trim();
  } catch {}
  if (!text) {
    // Icon packages name their author, but bring no text.
    const { author } = JSON.parse(readFileSync(from + "info.json", "utf8"));
    text = `Copyright (c) ${author.name} (${author.url})${terms[license] ?? ""}`;
  }
  notices.push([name, version, license, "", text].join("\n"));
}
for (const { file, bold } of fonts) {
  const from = "node_modules/@fontsource/" + file + "/files/" + file;
  for (const part of ["latin", "latin-ext"])
    for (const weight of bold ? [400, 700] : [400])
      copyFileSync(
        `${from}-${part}-${weight}-normal.woff2`,
        `${target}fonts/${file}-${part}-${weight}.woff2`,
      );
  notice("@fontsource/" + file);
}
/** Thin, light and bold variants would only fill the lists. */
const wanted = {
  ph: (name) => !/-(thin|light|bold)$/.test(name),
  // A few logos are as large as all others together.
  logos: (_, body) => body.length <= 20_000,
};
for (const { id } of iconSets) {
  const name = "@iconify-json/" + id;
  const set = JSON.parse(
    readFileSync("node_modules/" + name + "/icons.json", "utf8"),
  );
  const icons = Object.entries(set.icons).filter(
    ([key, { body, hidden }]) => !hidden && (wanted[id]?.(key, body) ?? true),
  );
  const folder = target + "icons/" + id + "/";
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    folder + "index.json",
    JSON.stringify(icons.map(([key]) => key)),
  );
  for (let i = 0; i < icons.length; i += perFile)
    writeFileSync(
      folder + i / perFile + ".json",
      JSON.stringify(
        icons.slice(i, i + perFile).map(([key, icon]) => {
          if (/<(script|style|image|foreignObject)|\son\w+=/i.test(icon.body))
            throw Error("Icon with active content: " + id + ":" + key);
          // Several icons in one picture must not share the names inside.
          const body = icon.body.replace(
            /(\sid="|url\(#|href="#)([^")]+)/g,
            "$1" + key + "-$2",
          );
          const width = icon.width ?? set.width ?? 16;
          return [body, width, icon.height ?? set.height ?? 16];
        }),
      ),
    );
  notice(name);
}
writeFileSync(target + "licenses.txt", notices.join("\n\n---\n\n") + "\n");
