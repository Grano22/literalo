// Lists the checksums of scripts that are loaded later, because the builder adds
// them only to the first ones. serve.ts allows this list and no other inline script.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const folder = "dist/browser/";
const integrity = Object.fromEntries(
  readdirSync(folder)
    .filter((name) => /^chunk-.*\.js$/.test(name))
    .map((name) => {
      const sum = createHash("sha384").update(readFileSync(folder + name));
      return ["/" + name, "sha384-" + sum.digest("base64")];
    }),
);
const page = readFileSync(folder + "index.html", "utf8");
const list = `<script type="importmap">${JSON.stringify({ integrity })}</script>`;
const next = page.replace("</head>", () => list + "</head>");
if (next === page) throw Error("No place for the checksums");
writeFileSync(folder + "index.html", next);
