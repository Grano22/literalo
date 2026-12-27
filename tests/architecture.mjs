import assert from "node:assert/strict";
import { resolve, relative } from "node:path";
import ts from "typescript";

const root = process.cwd();
const config = ts.readConfigFile("tsconfig.json", ts.sys.readFile);
const project = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
const zone = (path) => path.match(/^features\/([^/]+)\/(server|web)\//);
function violation(from, to) {
  const source = zone(from);
  const target = zone(to);
  if (from.startsWith("packages/shared/") && !to.startsWith("packages/shared/"))
    return "Shared contracts must be runtime independent";
  if (source && to.startsWith("packages/shared/")) return;
  if (source && !target)
    return "Features must not import bootstrap or test code";
  if (!target) return;
  if (
    (source?.[2] ?? (from.startsWith("web/") ? "web" : "server")) !== target[2]
  )
    return "Server and browser modules must stay separate";
  if (source?.[1] === target[1]) return;
  const publicEntry = to.endsWith("/index.ts");
  if (
    publicEntry &&
    (!source ||
      (from === "features/workspace/web/app.ts" &&
        ["accounts", "mcp", "plugins", "specs"].includes(target[1])))
  )
    return;
  return "Compose slices through public entry points";
}

assert.ok(
  violation(
    "features/accounts/server/auth.ts",
    "features/workspace/server/index.ts",
  ),
);
assert.ok(
  violation(
    "features/accounts/web/account.ts",
    "features/accounts/server/index.ts",
  ),
);
assert.ok(
  violation("packages/shared/index.ts", "features/accounts/server/index.ts"),
);
assert.equal(
  violation("server.ts", "features/accounts/server/index.ts"),
  undefined,
);

const errors = [];
for (const filename of project.fileNames) {
  const from = relative(root, filename);
  const code = ts.sys.readFile(filename);
  for (const { fileName: specifier } of ts.preProcessFile(code, true, true)
    .importedFiles) {
    const target = ts.resolveModuleName(
      specifier,
      resolve(filename),
      project.options,
      ts.sys,
    ).resolvedModule;
    if (!target || target.isExternalLibraryImport) {
      if (
        (from.startsWith("web/") || zone(from)?.[2] === "web") &&
        /^(bun:|node:|bunqueue(?:\/|$)|better-auth$)/.test(specifier)
      )
        errors.push(from + " imports server dependency " + specifier);
      continue;
    }
    const to = relative(root, target.resolvedFileName);
    const reason = violation(from, to);
    if (reason) errors.push(from + " → " + to + " — " + reason);
  }
}
assert.deepEqual(errors, []);
console.log("Architecture checks passed");
