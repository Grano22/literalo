// CHANGELOG.md has one section for each version, and a release takes its own.
//   node scripts/changelog.mjs add      writes the next section from the commits
//   node scripts/changelog.mjs notes    prints the newest section
//   node scripts/changelog.mjs release  tells CI which version to release, if any
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const heading = /^## \[(\d+\.\d+\.\d+)\](?: - \d{4}-\d{2}-\d{2})?$/;
/** The newest version and what is written about it. */
export function newest(changelog) {
  const lines = changelog.split("\n");
  const at = lines.findIndex((line) => heading.test(line));
  if (at < 0) return;
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  const notes = rest.slice(0, end < 0 ? undefined : end).join("\n");
  return { version: heading.exec(lines[at])[1], notes: notes.trim() };
}

/** The types that people who use Literalo notice, by the title they get. */
const titles = {
  feat: "Added",
  fix: "Fixed",
  hotfix: "Fixed",
  security: "Security",
  perf: "Changed",
  refactor: "Changed",
  ui: "Changed",
  a11y: "Changed",
  i18n: "Changed",
  revert: "Changed",
  deps: "Changed",
};
const commit =
  /^(?:[^\p{L}\p{N}]+ )?(?<type>[a-z0-9]+)(?:\((?<id>[^)]+)\))?(?<breaking>!)?: (?<about>.+)$/u;
/** Reads a message such as "✨ feat(003): style forms". */
export function read(message) {
  const [subject, ...body] = message.trim().split("\n");
  const found = commit.exec(subject)?.groups;
  if (!found) return;
  const { type, id, about } = found;
  const breaking =
    !!found.breaking || body.some((x) => /^BREAKING[ -]CHANGE: /.test(x));
  return { type, id, about, breaking, title: titles[type] };
}
/** New features raise the second number, everything else the third one. */
export function next(version, commits) {
  if (!version) return "0.1.0";
  const [major, minor, patch] = version.split(".").map(Number);
  // Before 1.0.0 nothing is promised, so a breaking change is no new major.
  if (commits.some((x) => x.breaking))
    return major ? `${major + 1}.0.0` : `0.${minor + 1}.0`;
  if (commits.some((x) => x.type === "feat")) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}
/** Names in code marks do not notify the people who are called like that. */
const plain = (text) =>
  (text[0].toUpperCase() + text.slice(1)).replace(
    /(?<![\w`])@[\w-]+(?:\/[\w.-]+)?/g,
    "`$&`",
  );
export function section(version, date, commits) {
  const groups = new Map();
  const put = (title, line) =>
    groups.set(title, [...(groups.get(title) ?? []), line]);
  for (const { breaking, title, about, id } of commits) {
    const line = `- ${plain(about)}${/^\d+$/.test(id ?? "") ? ` (${id})` : ""}`;
    if (breaking) put("Breaking changes", line);
    else if (title) put(title, line);
  }
  const order = ["Breaking changes", "Added", "Changed", "Fixed", "Security"];
  const text = order.flatMap((title) =>
    groups.has(title)
      ? [`### ${title}`, "", ...new Set(groups.get(title)), ""]
      : [],
  );
  return text.length
    ? [`## [${version}] - ${date}`, "", ...text].join("\n")
    : undefined;
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const commitsSince = (from) =>
  git("log", "-z", "--format=%B", from ? from + "..HEAD" : "HEAD")
    .split("\0")
    .flatMap((message) => read(message) ?? []);
const file = "CHANGELOG.md";
const commands = {
  add() {
    const changelog = readFileSync(file, "utf8");
    const before = newest(changelog);
    const last = before && git("log", "-1", "--format=%H", "--", file).trim();
    const commits = commitsSince(last);
    const version = next(before?.version, commits);
    const text = section(version, new Date().toLocaleDateString("sv"), commits);
    if (!text) return console.log("Nothing to release since the last version.");
    const at = changelog.search(/^## /m);
    const [head, rest] =
      at < 0
        ? [changelog.trimEnd() + "\n\n", ""]
        : [changelog.slice(0, at), "\n" + changelog.slice(at)];
    writeFileSync(file, head + text.trimEnd() + "\n" + rest);
    console.log(`Added ${version} to ${file}. Read it before you commit it.`);
  },
  notes() {
    console.log(newest(readFileSync(file, "utf8"))?.notes ?? "");
  },
  release() {
    const { version, notes } = newest(readFileSync(file, "utf8")) ?? {};
    if (!notes) throw Error(`${file} says nothing about the newest version`);
    const tag = "v" + version;
    const known = git("tag", "--list", tag).trim();
    if (!known) {
      console.log("Releasing " + tag);
      if (process.env.GITHUB_OUTPUT)
        appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
      return;
    }
    const waiting = commitsSince(tag).filter(
      ({ type, breaking }) =>
        breaking || /^(feat|fix|hotfix|security)$/.test(type),
    );
    if (!waiting.length) return console.log(`Nothing to release since ${tag}.`);
    console.error(
      `These changes are in no version of ${file}. Run npm run changelog:\n` +
        waiting.map(({ about }) => "- " + about).join("\n"),
    );
    process.exitCode = 1;
  },
};
if (import.meta.main) {
  const command = commands[process.argv[2]];
  if (!command) throw Error("Use add, notes or release");
  command();
}
