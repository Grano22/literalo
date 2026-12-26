// Prepares the fonts that the board offers, so browsers get them from Literalo
// and never from another site. Runs before every build.
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { fonts } from "../features/workspace/web/drawing/fonts.ts";

const target = "public/library/";
rmSync(target, { recursive: true, force: true });
mkdirSync(target + "fonts", { recursive: true });
const notices = [];
function notice(name) {
  const from = "node_modules/" + name + "/";
  const { version, license } = JSON.parse(readFileSync(from + "package.json"));
  let text = "";
  try {
    text = readFileSync(from + "LICENSE", "utf8").trim();
  } catch {}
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
writeFileSync(target + "licenses.txt", notices.join("\n\n---\n\n") + "\n");
