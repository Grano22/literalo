// Versions, release notes, and what the content checks find.
import { expect, test } from "bun:test";
import { newest, next, read, section } from "../scripts/changelog.mjs";
import { hiddenIn, snippetsOf, unsafeIn } from "../scripts/content.mjs";

const all = (...messages) => messages.map(read);
test("commits are read with and without an emoji", () => {
  expect(read("✨ feat(003): style forms")).toMatchObject({
    ...{ type: "feat", id: "003", about: "style forms", breaking: false },
  });
  expect(read("🏗️ build: use Bun")).toMatchObject({ type: "build" });
  expect(read("feat(api)!: remove endpoint").breaking).toBe(true);
  expect(read("fix: x\n\nBREAKING CHANGE: new format").breaking).toBe(true);
  expect(read("Merge branch main")).toBeUndefined();
});
test("the version rises by what changed", () => {
  expect(next(undefined, [])).toBe("0.1.0");
  expect(next("1.4.2", all("fix: a", "feat: b"))).toBe("1.5.0");
  expect(next("1.4.2", all("🐛 fix: a", "docs: b"))).toBe("1.4.3");
  expect(next("1.4.2", all("feat!: a"))).toBe("2.0.0");
  expect(next("0.4.2", all("feat!: a"))).toBe("0.5.0");
});
test("a release takes only the part of its own version", () => {
  const commits = all(
    ...["✨ feat(061): add a license", "📚 docs: explain it"],
    ...["⬆️ deps: bump @angular/core", "🐛 fix!: drop the old file"],
  );
  const text = section("0.2.0", "2027-01-02", commits);
  const file = `# Changelog\n\nAbout.\n\n${text}\n## [0.1.0] - 2026-12-27\n\n- Old\n`;
  const { version, notes } = newest(file);
  expect(version).toBe("0.2.0");
  expect(notes).toBe(
    "### Breaking changes\n\n- Drop the old file\n\n### Added\n\n- Add a license (061)\n\n### Changed\n\n- Bump `@angular/core`",
  );
  expect(section("0.2.1", "2027-01-02", all("docs: x"))).toBeUndefined();
  expect(newest("# Changelog\n")).toBeUndefined();
});
test("hidden characters are found, emoji are not", () => {
  const found = hiddenIn("a\nb\u202Ec\u200b");
  expect(found.map((x) => [x.line, x.problem])).toEqual([
    [2, "hidden character U+202E"],
    [2, "hidden character U+200B"],
  ]);
  expect(hiddenIn("👩‍💻 🏗️ zażółć 中文")).toEqual([]);
  expect(hiddenIn("ad\u200dmin")).toHaveLength(1);
});
test("unsafe code is found in sources and examples", () => {
  // Put together here, so that this file passes its own check.
  const bad = [
    "eval(x)",
    "new Function('return 1')",
    "setTimeout('x()', 1)",
    "el.innerHTML = name",
    "document.write(name)",
    "s.bypassSecurityTrustHtml(name)",
    "import { exec } from 'node:child_process'; exec('ls ' + name)",
    "spawn('ls', { shell: true })",
    "connect({ rejectUnauthorized: false })",
    "const = 1",
  ];
  for (const code of bad)
    expect([code, unsafeIn(code).length > 0]).toEqual([code, true]);
  const good =
    "db.exec(sql); /a/.exec(b); setTimeout(() => x(), 1); el.textContent = a; const s = 'eval(x)';";
  expect(unsafeIn(good)).toEqual([]);
  const markdown =
    "Text\n\n```js\nconst a = 1;\neval(a);\n```\n\n```sh\neval x\n```\n\n````md\n```ts\neval(1)\n```\n````\n";
  expect(snippetsOf(markdown)).toEqual([
    { line: 3, code: "const a = 1;\neval(a);" },
  ]);
});
