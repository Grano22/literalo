// Prints the licenses of everything that the executable contains.
import { existsSync, readdirSync, readFileSync } from "node:fs";

const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
const line = "\n" + "-".repeat(80) + "\n";
const all = [
  "Literalo contains Bun, which is under the MIT license and links the LGPL-2\nlibrary JavaScriptCore. How to get and relink it: https://bun.com/docs/project/license",
];
const seen = new Set();
for (const [folder, { version, license, dev }] of Object.entries(packages)) {
  // Tools that build Literalo stay out. The page brings its own list below.
  if (!folder || dev || !existsSync(folder)) continue;
  const name = folder.replace(/^.*node_modules\//, "") + " " + version;
  if (seen.has(name)) continue;
  seen.add(name);
  const texts = readdirSync(folder)
    .filter((x) => /^(licen[sc]e|notice|copying)([.-]|$)/i.test(x))
    .filter((x) => !/\.[cm]?[jt]s$/.test(x))
    .map((x) => readFileSync(folder + "/" + x, "utf8").trim());
  all.push(`${name}\nLicense: ${license}\n\n${texts.join("\n\n")}`.trim());
}
for (const file of ["dist/3rdpartylicenses.txt", "public/library/licenses.txt"])
  all.push(readFileSync(file, "utf8").trim());
console.log(all.join("\n" + line + "\n"));
