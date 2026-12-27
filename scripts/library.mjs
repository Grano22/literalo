// Prepares the fonts and icons that the board offers, so browsers get them from Literalo
// and never from another site. Runs before every build.
import { withoutEval } from "./basis.mjs";
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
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

// Decoders of 3D files start as workers. three.js puts their scripts together in
// the page, which the security policy forbids, so they become files here.
const jsm = "node_modules/three/examples/jsm/";
mkdirSync(target + "decoders", { recursive: true });
const bodyOf = (code) =>
  code.slice(code.indexOf("{") + 1, code.lastIndexOf("}"));
const dracoLoader = readFileSync(jsm + "loaders/DRACOLoader.js", "utf8");
const from = dracoLoader.indexOf("function DRACOWorker()");
const to = dracoLoader.indexOf("\nexport {", from);
if (from < 0 || to < 0) throw Error("The Draco worker was not found");
writeFileSync(
  target + "decoders/draco.js",
  readFileSync(jsm + "libs/draco/gltf/draco_wasm_wrapper.js", "utf8") +
    "\n" +
    bodyOf(dracoLoader.slice(from, to)),
);
const { KTX2Loader } = await import("three/examples/jsm/loaders/KTX2Loader.js");
const names = ["EngineFormat", "EngineType", "TranscoderFormat", "BasisFormat"];
writeFileSync(
  target + "decoders/basis.js",
  names.map((x) => `let _${x} = ${JSON.stringify(KTX2Loader[x])};\n`).join("") +
    withoutEval(readFileSync(jsm + "libs/basis/basis_transcoder.js", "utf8")) +
    "\n" +
    bodyOf(KTX2Loader.BasisWorker.toString()),
);
copyFileSync(
  jsm + "libs/draco/gltf/draco_decoder.wasm",
  target + "decoders/draco.wasm",
);
copyFileSync(
  jsm + "libs/basis/basis_transcoder.wasm",
  target + "decoders/basis.wasm",
);
notice("three");

// What PDF.js needs for East Asian text, for fonts that are missing in a file, and
// for some kinds of pictures.
const pdf = "node_modules/pdfjs-dist/";
for (const [folder, to, wanted] of [
  ["cmaps", "cmaps", /\.bcmap$/],
  ["standard_fonts", "fonts", /\.(ttf|pfb)$/],
  ["wasm", "wasm", /^(openjpeg|jbig2|qcms_bg)\.wasm$/],
  ["iccs", "wasm", /\.icc$/],
]) {
  mkdirSync(target + "pdf/" + to, { recursive: true });
  const files = readdirSync(pdf + folder);
  if (!files.some((x) => wanted.test(x)))
    throw Error("PDF.js has no files in " + folder);
  for (const file of files) {
    if (wanted.test(file))
      copyFileSync(
        pdf + folder + "/" + file,
        target + "pdf/" + to + "/" + file,
      );
    if (/^LICENSE(?!.*QUICKJS)/.test(file))
      notices.push(
        "PDF.js " +
          folder +
          " " +
          file +
          "\n\n" +
          readFileSync(pdf + folder + "/" + file, "utf8").trim(),
      );
  }
}
notice("pdfjs-dist");
// TypeScript has the same license and brings its text.
const apache = readFileSync("node_modules/typescript/LICENSE.txt", "utf8");
for (const [name, address] of [
  ["Draco", "https://github.com/google/draco"],
  ["Basis Universal", "https://github.com/BinomialLLC/basis_universal"],
])
  notices.push([name, address, "Apache-2.0", "", apache.trim()].join("\n"));
writeFileSync(target + "licenses.txt", notices.join("\n\n---\n\n") + "\n");
