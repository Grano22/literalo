// Decides what to change in specs, on a repository like those people have.
import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkFolder, openFolder } from "../features/specs/server/folder";
import {
  closest,
  difference,
  entries,
  merged,
  plain,
  reworded,
} from "../features/specs/server/markdown";
import { plan } from "../features/specs/server/plan";

const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "lit-specs-")));
afterAll(() => fs.rmSync(base, { recursive: true, force: true }));
const git = (root, ...args) =>
  spawnSync("git", [
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t.invalid",
    "-c",
    "commit.gpgsign=false",
    "-C",
    root,
    ...args,
  ]);
const spec = `# Offline maps

Status: In progress

## Acceptance criteria

- **AC1** A region is chosen on the map and its size is shown before
  the download starts.
- **AC2** An interrupted download continues.

## Open decisions

- Whether tiles may be kept for more than 30 days.
- A smaller format for old phones.
`;
const tasks = `# Delivery tasks

- [x] Choose a region (AC1).
- [ ] Linux and Windows runs. See the [platform list](../../docs/platforms.md).
- [ ] Continue downloads

## Evidence

- Tested on a phone.
`;
const index = `# Specs

| Spec | Status | Subject |
| --- | --- | --- |
| [0001](0001-tides/spec.md) | Implemented | Tides |

| [0002](0002-offline-maps/spec.md) | In progress | Offline maps |

The end.
`;
const files = {
  "specs/README.md": index,
  "specs/_template/spec.md":
    "# Feature title\n\nStatus: Draft\n\n## Problem\n\nDescribe it.\n\n## Scope\n\nList it.\n\n## Acceptance criteria\n\nAssign stable IDs such as AC1.\n\n## Open decisions\n\nRecord questions.\n",
  "specs/_template/tasks.md": "# Delivery tasks\n\n- [ ] Define a change.\n",
  "specs/_template/plan.md": "# Plan\n",
  "specs/0001-tides/spec.md": "# Tides\n",
  "specs/0002-offline-maps/spec.md": spec,
  "specs/0002-offline-maps/tasks.md": tasks,
};
const adr = {
  "docs/adr/_template.md":
    "# ADR NNNN — Title\n\n**Status** · Proposed | Accepted\n\n## Context\n\nWhy.\n\n## Decision\n\nWhat.\n\n## Links\n",
  "docs/adr/0007-tiles.md": "# ADR 0007 — Tiles\n",
  "docs/adr/README.md":
    "| ADR | Status | Decision |\n| --- | --- | --- |\n| [0007](0007-tiles.md) | Accepted | Tiles |\n",
};
let count = 0;
function repository(content = files) {
  const root = join(base, "r" + count++);
  for (const [path, text] of Object.entries(content)) {
    fs.mkdirSync(dirname(join(root, path)), { recursive: true });
    fs.writeFileSync(join(root, path), text);
  }
  git(root, "init", "-q");
  git(root, "add", "-A");
  expect(git(root, "commit", "-qm", "first").status).toBe(0);
  return root;
}
const project = randomUUID();
const make = (kind, title, data = {}, parent = project) => ({
  ...{ id: randomUUID(), kind, title, data, parent, revision: 1 },
});
const maps = make("Feature", "Offline maps", {
  "Mentioned in": "specs/0002-offline-maps/spec.md",
});
const ticket = (title, data) =>
  make("Ticket", title, { Status: "Prepared", Feature: maps.id, ...data });
/** A workspace and a repository, where chosen changes are carried out. */
function world(items, content) {
  const root = repository(content);
  const state = { project, links: {} };
  const written = {};
  const at = (item) => items.findIndex(({ id }) => id === item.id);
  const look = () => plan(items, project, openFolder(root, written), state);
  const w = {
    ...{ root, items, look },
    read: (path) => fs.readFileSync(join(root, path), "utf8"),
    change(item, data, title) {
      const old = items[at(item)];
      items[at(item)] = {
        ...old,
        title: title ?? old.title,
        data: { ...old.data, ...data },
      };
    },
    edit(path, from, to) {
      expect(w.read(path)).toContain(from);
      fs.writeFileSync(join(root, path), w.read(path).replace(from, to));
      git(root, "commit", "-qam", "edit");
    },
    now: (item) => items[at(item)],
    agree() {
      state.links = look().links;
    },
    apply(change, side = "file") {
      const folder = openFolder(root, written);
      expect(change[side].blocked).toBeUndefined();
      for (const { path, run } of change[side].files) {
        const before = folder.read(path);
        written[path] = folder.write(path, run(before), before);
        expect(written[path]).toBeString();
      }
      for (const { id, run } of change[side].records) {
        const i = items.findIndex((x) => x.id === id);
        items[i] = run(items[i]);
      }
      w.agree();
    },
  };
  return w;
}
const only = (w, kind) => {
  const { changes } = w.look();
  expect(changes.map((x) => x.kind)).toEqual([kind]);
  return changes[0];
};

test("lists keep their form", () => {
  const [first, second] = entries(spec);
  expect(first).toMatchObject({
    code: "AC1",
    end: first.start + 2,
    headings: ["Offline maps", "Acceptance criteria"],
  });
  expect(first.text).toBe(
    "A region is chosen on the map and its size is shown before the download starts.",
  );
  expect(second.done).toBeUndefined();
  expect(reworded(spec, second, "Downloads continue.")).toEqual([
    "- **AC2** Downloads continue.",
  ]);
  expect(reworded(spec, first, "word ".repeat(20))).toEqual([
    "- **AC1** " + "word ".repeat(11).trim(),
    "  " + "word ".repeat(9).trim(),
  ]);
  const [bold] = entries("- **AC3 Name.** Text");
  expect(reworded("- **AC3 Name.** Text", bold, "Name. More")).toEqual([
    "- **AC3 Name.** More",
  ]);
  expect(reworded("- **AC3 Name.** Text", bold, "New")).toEqual([
    "- **AC3** New",
  ]);
  expect(entries("```\n- [ ] code\n```\n- UTF-8 works")).toMatchObject([
    { text: "UTF-8 works", code: undefined },
  ]);
  expect(entries("- a\n  - b\n\n  more\n- c").map(({ last }) => last)).toEqual([
    4, 2, 5,
  ]);
  expect(difference("a\nb\nc\nd\ne\nf\n", "a\nb\nc\nX\ne\nf\n")).toBe(
    "  b\n  c\n- d\n+ X\n  e\n  f",
  );
  expect(
    closest("Run on Linux and Windows", [
      { text: "Linux and Windows runs" },
      { text: "Docker runs on Linux" },
    ])?.text,
  ).toBe("Linux and Windows runs");
});

test("words that stay keep their formatting", () => {
  const old =
    "Open `a b` and [the list](../x.md), then **every one of** `&__title` twice.";
  expect(merged(old, plain(old))).toBe(old);
  expect(
    merged(
      old,
      "Always open a b and the list, then every one of &__title once.",
    ),
  ).toBe(
    "Always open `a b` and [the list](../x.md), then **every one of** `&__title` once.",
  );
  expect(merged(old, "Open a c and the list")).toBe("Open a c and the list");
  expect(plain(plain("`&__title` _x_"))).toBe(plain("`&__title` _x_"));
  expect(entries("- **AC17** — In a sheet")).toMatchObject([
    { code: "AC17", lead: "- **AC17** — ", text: "In a sheet" },
  ]);
});

test("a new feature becomes a spec from the template", () => {
  const feature = make("Feature", "Ex|port: GPX & CSV", {
    Description: "Sailors share tracks.\n\n## Not a section\n<!-- hidden",
  });
  const work = make("Ticket", "Write GPX", {
    Status: "Draft",
    Feature: feature.id,
    "Acceptance criteria": "- [ ] A file opens in other apps.",
  });
  const w = world([maps, feature, work]);
  const change = only(w, "feature");
  expect(change.path).toBe("specs/0003-ex-port-gpx-csv/spec.md");
  expect(w.read("specs/README.md")).toBe(index);
  w.apply(change);
  expect(w.read(change.path)).toBe(
    "# Ex|port: GPX & CSV\n\nStatus: Draft\n\n## Problem\n\nSailors share tracks.\n\n\\## Not a section\n&lt;!-- hidden\n\n## Scope\n\nList it.\n\n## Acceptance criteria\n\n- **AC1** A file opens in other apps.\n\n## Open decisions\n\nRecord questions.\n",
  );
  expect(w.read("specs/0003-ex-port-gpx-csv/tasks.md")).toBe(
    "# Delivery tasks\n\n- [ ] Write GPX\n",
  );
  expect(w.read("specs/0003-ex-port-gpx-csv/plan.md")).toBe("# Plan\n");
  expect(w.read("specs/README.md")).toBe(
    index.replace(
      "Offline maps |\n",
      "Offline maps |\n| [0003](0003-ex-port-gpx-csv/spec.md) | Draft | Ex\\|port: GPX & CSV |\n",
    ),
  );
  expect(w.now(feature).data["Mentioned in"]).toBe(change.path);
  expect(w.now(work).data["Comprehensive description"]).toBe(
    "Source: specs/0003-ex-port-gpx-csv/tasks.md#delivery-tasks",
  );
  expect(w.look().changes).toEqual([]);
});

test("a repository with one file for each spec keeps that form", () => {
  const w = world([make("Feature", "Export")], {
    "specs/README.md":
      "| Specification | Status |\n| --- | --- |\n| [008 Tides](008-tides.md) | Implemented |\n",
    "specs/template.md":
      "# NNN Feature name\n\nStatus — Proposed\n\n## Request\n\nDescribe.\n",
    "specs/008-tides.md": "# 008 Tides\n",
  });
  const change = only(w, "feature");
  w.apply(change);
  expect(w.read("specs/009-export.md")).toStartWith(
    "# 009 Export\n\nStatus — Proposed\n",
  );
  expect(w.read("specs/README.md")).toEndWith(
    "| [009 Export](009-export.md) | Proposed |\n",
  );
});

test("a new ticket becomes a task before the evidence", () => {
  const w = world([
    maps,
    ticket("Warn below\n- [x] 100 MB"),
    ticket("Old idea", { Status: "Archived" }),
    ticket("Given up", { Status: "Abandoned" }),
    ticket("Not wanted", { Status: "Canceled" }),
  ]);
  w.apply(only(w, "ticket"));
  expect(w.read("specs/0002-offline-maps/tasks.md")).toBe(
    tasks.replace(
      "Continue downloads\n",
      "Continue downloads\n- [ ] Warn below - [x] 100 MB\n",
    ),
  );
  expect(w.look().changes).toEqual([]);
});

test("numbered tasks continue their numbers", () => {
  const w = world([maps, ticket("Third"), ticket("Fourth")], {
    ...files,
    "specs/0002-offline-maps/tasks.md":
      "# Tasks\n\n- [x] T009 [P] First\n- [ ] **T010** Second\n",
  });
  const { changes } = w.look();
  changes.forEach((change) => w.apply(change));
  expect(w.read("specs/0002-offline-maps/tasks.md")).toEndWith(
    "Second\n- [ ] **T011** Third\n- [ ] **T012** Fourth\n",
  );
  expect(w.look().changes).toEqual([]);
});

test("a finished ticket needs evidence to tick its task", () => {
  const done = ticket("Run it on Linux and Windows", {
    "Comprehensive description":
      "Linux and Windows runs. See the platform list.\n\nSource: specs/0002-offline-maps/tasks.md#delivery-tasks",
  });
  const w = world([maps, done]);
  expect(w.look().changes).toEqual([]);
  w.agree();
  w.change(done, { Status: "Developed" });
  expect(w.look().changes).toEqual([]);
  w.change(done, { Status: "Merged" });
  expect(only(w, "status")).toMatchObject({
    file: { blocked: "evidence" },
    literalo: undefined,
  });
  w.items.push(
    make("Comment", "**Evidence:** both passed, run 41\nmore", {}, done.id),
  );
  w.apply(only(w, "status"));
  expect(w.read("specs/0002-offline-maps/tasks.md")).toContain(
    "- [x] Linux and Windows runs. See the [platform list](../../docs/platforms.md).\n  - Evidence: both passed, run 41\n",
  );
  expect(w.read("specs/0002-offline-maps/spec.md")).toBe(spec);
  expect(w.look().changes).toEqual([]);
  // Opened again on one side only.
  w.change(done, { Status: "Developing" });
  w.apply(only(w, "status"));
  expect(w.read("specs/0002-offline-maps/tasks.md")).toContain(
    "- [ ] Linux and Windows",
  );
});

test("a task that is ticked in the file is offered to the ticket", () => {
  const work = ticket("Continue downloads");
  const w = world([maps, work]);
  w.agree();
  w.edit("specs/0002-offline-maps/tasks.md", "[ ] Continue", "[x] Continue");
  const change = only(w, "status");
  expect(change.file).toBeUndefined();
  expect(change.literalo).toMatchObject({
    field: "Status",
    before: "Prepared",
    after: "Developed",
  });
  w.apply(change, "literalo");
  expect(w.look().changes).toEqual([]);
});

test("names follow the side that changed", () => {
  const work = ticket("Continue downloads");
  const w = world([maps, work]);
  w.agree();
  w.change(work, {}, "Continue downloads after a restart");
  w.apply(only(w, "title"));
  expect(w.read("specs/0002-offline-maps/tasks.md")).toContain(
    "- [ ] Continue downloads after a restart\n",
  );
  w.edit(
    "specs/0002-offline-maps/tasks.md",
    "after a restart",
    "after any restart",
  );
  w.apply(only(w, "title"), "literalo");
  expect(w.now(work).title).toBe("Continue downloads after any restart");
  expect(w.look().changes).toEqual([]);
});

test("criteria keep their number and change on the right side", () => {
  const work = ticket("Continue downloads", {
    "Acceptance criteria":
      "- [ ] AC1: A region is chosen on the map and its size is shown before the download starts.\n- [ ] AC2: An interrupted download continues.",
  });
  const w = world([maps, work]);
  expect(w.look().changes).toEqual([]);
  w.agree();
  const criteria = (text) => ({
    "Acceptance criteria": w
      .now(work)
      .data["Acceptance criteria"].replace(...text),
  });
  w.change(work, criteria(["its size", "its exact size"]));
  const change = only(w, "criterion");
  expect(change.literalo).toBeUndefined();
  w.apply(change);
  expect(w.read("specs/0002-offline-maps/spec.md")).toBe(
    spec.replace(
      "its size is shown before\n  the download starts.",
      "its exact size is shown\n  before the download starts.",
    ),
  );
  w.edit(
    "specs/0002-offline-maps/spec.md",
    "download continues",
    "download resumes",
  );
  w.apply(only(w, "criterion"), "literalo");
  expect(w.now(work).data["Acceptance criteria"]).toEndWith(
    "- [ ] AC2: An interrupted download resumes.",
  );
  // Both changed, so a person decides.
  w.change(work, criteria(["download resumes", "download goes on"]));
  w.edit(
    "specs/0002-offline-maps/spec.md",
    "download resumes",
    "download never stops",
  );
  const both = only(w, "criterion");
  expect([!!both.file, !!both.literalo]).toEqual([true, true]);
  w.apply(both);
  expect(w.look().changes).toEqual([]);
  // One more criterion gets the next number.
  w.change(work, {
    "Acceptance criteria":
      w.now(work).data["Acceptance criteria"] + "\n- [ ] Old maps are removed.",
  });
  w.apply(only(w, "criterion"));
  expect(w.read("specs/0002-offline-maps/spec.md")).toContain(
    "- **AC3** Old maps are removed.\n\n## Open",
  );
  expect(w.look().changes).toEqual([]);
});

const question = () =>
  make("Discussion", "May tiles be kept for more than 30 days?", {
    Description:
      "The provider has terms.\n\nSource: specs/0002-offline-maps/spec.md#open-decisions",
  });
test("an answered question moves to the decisions", () => {
  const talk = question();
  const w = world([maps, talk]);
  expect(w.look().changes).toEqual([]);
  w.items.push(
    make("Comment", "Answer: No, the terms forbid it.", {}, talk.id),
  );
  w.apply(only(w, "question"));
  expect(w.read("specs/0002-offline-maps/spec.md")).toBe(
    spec.replace("- Whether tiles may be kept for more than 30 days.\n", "") +
      "\n## Decisions\n\n- Whether tiles may be kept for more than 30 days. No, the terms forbid it.\n",
  );
  expect(w.look().changes).toEqual([]);
});

test("an answered question becomes a draft of a decision record", () => {
  const talk = question();
  const w = world(
    [
      maps,
      talk,
      make("Comment", "Decision: No, the terms forbid it.", {}, talk.id),
    ],
    { ...files, ...adr },
  );
  w.apply(only(w, "question"));
  expect(
    w.read("docs/adr/0008-may-tiles-be-kept-for-more-than-30-days.md"),
  ).toBe(
    "# ADR 0008 — May tiles be kept for more than 30 days?\n\n**Status** · Proposed\n\n## Context\n\nThe provider has terms.\n\n## Decision\n\nNo, the terms forbid it.\n\n## Links\n",
  );
  expect(w.read("docs/adr/README.md")).toEndWith(
    "| Proposed | May tiles be kept for more than 30 days? |\n",
  );
  expect(w.read("specs/0002-offline-maps/spec.md")).toContain(
    "- [ADR 0008](../../docs/adr/0008-may-tiles-be-kept-for-more-than-30-days.md) is a draft for: Whether tiles",
  );
  expect(w.look().changes).toEqual([]);
});

test("files that somebody works on are left alone", () => {
  const w = world([maps, ticket("New work"), make("Feature", "Export")]);
  fs.appendFileSync(join(w.root, "specs/README.md"), "mine\n");
  fs.appendFileSync(
    join(w.root, "specs/0002-offline-maps/tasks.md"),
    "\nmine\n",
  );
  expect(
    w.look().changes.map(({ file }) => [file.blocked, file.blockedBy]),
  ).toEqual([
    ["uncommitted", "specs/README.md"],
    ["uncommitted", "specs/0002-offline-maps/tasks.md"],
  ]);
  // Changes of Literalo itself do not lock a file.
  const other = world([maps, ticket("One"), ticket("Two")]);
  other.apply(other.look().changes[0]);
  expect(other.look().changes[0].file.blocked).toBeUndefined();
});

test("records cannot reach other files", () => {
  const w = world([], {
    ...files,
    "secret.md": "- [ ] Secret\n",
    "specs/x.txt": "",
  });
  const outside = join(base, "outside.md");
  fs.writeFileSync(outside, "- [ ] Secret\n");
  fs.mkdirSync(join(base, "elsewhere"));
  fs.symlinkSync(outside, join(w.root, "specs/link.md"));
  fs.symlinkSync(join(base, "gone.md"), join(w.root, "specs/gone.md"));
  fs.symlinkSync(join(base, "elsewhere"), join(w.root, "specs/0009-link"));
  const folder = openFolder(w.root, {});
  for (const path of [
    "secret.md",
    "../outside.md",
    "specs/../secret.md",
    "/etc/x.md",
    "specs/x.txt",
    "specs/link.md",
    "specs/gone.md",
    "specs/0009-link/spec.md",
    "specs/a\\..\\b.md",
    "specs//a.md",
    ".git/x.md",
  ]) {
    expect(folder.safe(path)).toBeUndefined();
    expect(folder.read(path)).toBeUndefined();
    expect(folder.write(path, "x", undefined)).toBeUndefined();
  }
  expect(folder.safe("specs/0010-new/deep/spec.md")).toBeString();
  expect(fs.readFileSync(outside, "utf8")).toBe("- [ ] Secret\n");
  expect(fs.readdirSync(join(base, "elsewhere"))).toEqual([]);
});

test("only repositories are connected, and line ends are kept", () => {
  expect(checkFolder("specs")).toEqual({ problem: "absolute" });
  expect(checkFolder(join(base, "none"))).toEqual({ problem: "missing" });
  expect(checkFolder(base)).toEqual({ problem: "repository" });
  const root = repository({ "specs/a.md": "a\r\nb\r\n" });
  expect(checkFolder(root)).toEqual({ folder: root });
  fs.chmodSync(join(root, "specs/a.md"), 0o600);
  const folder = openFolder(root, {});
  expect(folder.write("specs/a.md", "a\nc\n", "changed")).toBeUndefined();
  expect(folder.write("specs/a.md", "a\nc\n", "a\nb\n")).toBeString();
  expect(fs.readFileSync(join(root, "specs/a.md"), "utf8")).toBe("a\r\nc\r\n");
  expect(fs.statSync(join(root, "specs/a.md")).mode & 0o777).toBe(0o600);
  expect(fs.readdirSync(join(root, "specs"))).toEqual(["a.md"]);
});
