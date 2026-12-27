import { closed, type Item } from "../../../packages/shared";
import { sum, type Folder } from "./folder";
import {
  appendItem,
  cellsOf,
  closest,
  difference,
  entries,
  fillSection,
  linesOf,
  oneLine,
  paragraphs,
  plain,
  replaceLines,
  reworded,
  section,
  ticked,
  unlinked,
  type Entry,
} from "./markdown";

/** What both sides said when they last agreed. */
type Pair = { l: string; f: string };
export type Link = {
  path: string;
  /** The task of a ticket. `l` is null while its status says nothing. */
  task?: { title: string; text: string; l: boolean | null; f: boolean };
  criteria?: Pair[];
};
export type State = { project: string; links: Record<string, Link> };

type FileEdit = {
  path: string;
  run(text: string | undefined): string | undefined;
};
type RecordEdit = { id: string; run(item: Item): Item | undefined };
type FileSide = { diff: { path: string; created: boolean; text: string }[] };
type RecordSide = { field: string; before: string; after: string };
type Side<T> = T & {
  /** Proves that what is applied is what was shown. */
  token: string;
  blocked?: "evidence" | "uncommitted" | "unclear";
  /** The file with uncommitted changes. */
  blockedBy?: string;
  files: FileEdit[];
  records: RecordEdit[];
};
export type Kind =
  "feature" | "ticket" | "status" | "title" | "criterion" | "question";
export type Change = {
  id: string;
  kind: Kind;
  title: string;
  record: { id: string; kind: Item["kind"] };
  path: string;
  /** Matched by its words, so a person should look twice. */
  guessed?: boolean;
  file?: Side<FileSide>;
  literalo?: Side<RecordSide>;
};

const finished = ["Merged", "Released"];
const undecided = ["Developed", "Testing", "Review", ...closed];
const openHeading =
  /open (decisions|questions|points)|unresolved|needs? clarification/i;
const criteriaHeading = /acceptance/i;
const taskHeading = /tasks|delivery|to ?do/i;
const criteriaField = "Acceptance criteria";
const details = "Comprehensive description";
const below = (entry: Entry, name: RegExp) =>
  entry.headings.some((heading) => name.test(heading));
const same = (a: string, b: string) => plain(a) === plain(b);
/** The last word that starts a line with one of these names. */
function said(names: string, texts: string[]) {
  const pattern = new RegExp(
    `^[\\s*_>-]*(?:${names})[\\s*_]*[:.][\\s*_]*(\\S.*)$`,
    "im",
  );
  for (const text of texts) {
    const found = pattern.exec(text)?.[1];
    if (found) return oneLine(found);
  }
}
const sourceOf = (text = "") =>
  /^Source:\s*`?([^\s`#]+\.md)(?:#\S*)?`?\s*$/m.exec(text)?.[1];
const slug = (title: string) =>
  title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 50)
    .replace(/^-+|-+$/g, "") || "untitled";
const withData = (item: Item, field: string, value: string): Item => ({
  ...item,
  data: { ...item.data, [field]: value },
});

/** Finds what to change on either side. It writes nothing. */
export function plan(
  items: Item[],
  project: string,
  folder: Folder,
  state: State,
) {
  const changes: Change[] = [];
  const links: State["links"] = {};
  const own = items.filter((item) => item.parent === project);
  const of = (kind: Item["kind"]) => own.filter((item) => item.kind === kind);
  const comments = (id: string) =>
    items
      .filter((item) => item.kind === "Comment" && item.parent === id)
      .map(({ title }) => title);
  const readable = (path?: string) =>
    path && folder.safe(path) && folder.read(path) !== undefined
      ? path
      : undefined;
  const isSpec = (path?: string) =>
    path?.startsWith(folder.specs + "/") ? path : undefined;

  function fileSide(
    files: FileEdit[],
    records: RecordEdit[] = [],
    blocked?: "evidence",
  ): Side<FileSide> {
    let reason: Side<FileSide>["blocked"] = blocked;
    let blockedBy: string | undefined;
    const diff = files.map(({ path, run }) => {
      const before = folder.read(path);
      const after = run(before);
      if (after === undefined || !folder.safe(path)) reason = "unclear";
      else if (folder.busy(path)) {
        reason = "uncommitted";
        blockedBy = path;
      }
      return {
        path,
        created: before === undefined,
        text: difference(before ?? "", after ?? before ?? ""),
      };
    });
    return {
      ...{ diff, files, records, blocked: reason, blockedBy },
      token: sum(JSON.stringify(diff)),
    };
  }
  function recordSide(
    item: Item,
    field: string,
    before: string,
    after: string,
    run: RecordEdit["run"],
  ): Side<RecordSide> {
    return {
      ...{ field, before, after, files: [], records: [{ id: item.id, run }] },
      token: sum(JSON.stringify([item.id, field, before, after])),
    };
  }
  const swap = (
    path: string,
    entry: Entry,
    next: (text: string) => string[],
  ) => {
    const text = folder.read(path)!;
    const before = linesOf(text, entry);
    const after = next(text);
    return {
      path,
      run: (now?: string) => now && replaceLines(now, before, after),
    } as FileEdit;
  };

  // The next free number, also when several files are new.
  const numbers = new Map<string, { width: number; next: number }>();
  function number(base: string) {
    let found = numbers.get(base);
    if (!found) {
      const used = folder.list(base).flatMap((name) => {
        const digits = /^(\d{2,5})-/.exec(name)?.[1];
        return digits ? [digits] : [];
      });
      found = {
        width: used.length ? used[used.length - 1].length : 3,
        next: Math.max(0, ...used.map(Number)) + 1,
      };
      numbers.set(base, found);
    }
    return String(found.next++).padStart(found.width, "0");
  }
  const template = (base: string, name: string) =>
    [`_template/${name}`, `template/${name}`, `_${name}`, name]
      .map((path) => base + "/" + path)
      .find(readable);
  const titled = (text: string, digits: string, title: string) => {
    const words = oneLine(title);
    let done = false;
    return text.replace(/^# .*$/m, (line) => {
      if (done) return line;
      done = true;
      const place = /^(# (?:ADR )?)N{2,}(\s*[—–·:-]?\s*)/.exec(line);
      return place
        ? place[1] + digits + (place[2] || " ") + words
        : "# " + words;
    });
  };
  const statusOf = (text: string) =>
    /^\W*Status\W*(?:[:·—–-])\W*([\p{L} ]+)/mu.exec(text)?.[1].trim();
  /** A row like the last one, or a list item, for a new numbered file. */
  function indexed(
    base: string,
    digits: string,
    target: string,
    title: string,
    status: string,
  ): FileEdit[] {
    const path = base + "/README.md";
    const text = readable(path) && folder.read(path);
    if (!text) return [];
    const lines = text.split("\n");
    const linked = /\]\((?:\.\/)?\d{2,5}-[^)]*\)/;
    const at = lines.findLastIndex((line) => linked.test(line));
    if (at < 0) return [];
    const words = oneLine(title).replace(/\|/g, "\\|");
    const link = (line: string) =>
      /\[\d+\]\(/.test(line)
        ? `[${digits}](${target})`
        : `[${digits} ${words.replace(/[[\]]/g, "\\$&")}](${target})`;
    let row: string;
    if (/^\s*\|/.test(lines[at])) {
      let head = at;
      // Tables may be split, so the closest header above counts.
      while (head > 0 && !/^\s*\|[\s:|-]+\|\s*$/.test(lines[head])) head--;
      const names = cellsOf(lines[Math.max(0, head - 1)]);
      row =
        "| " +
        cellsOf(lines[at])
          .map((cell, i) =>
            linked.test(cell)
              ? link(cell)
              : /status/i.test(names[i] ?? "")
                ? status
                : /date/i.test(names[i] ?? "")
                  ? ""
                  : words,
          )
          .join(" | ") +
        " |";
    } else if (/^\s*[-*+] /.test(lines[at]))
      row = /^\s*[-*+] /.exec(lines[at])![0] + link(lines[at]);
    else return [];
    return [
      {
        path,
        run(now) {
          const rows = now?.split("\n");
          const last = rows?.findLastIndex((line) => linked.test(line)) ?? -1;
          if (!rows || last < 0) return;
          rows.splice(last + 1, 0, row);
          return rows.join("\n");
        },
      },
    ];
  }

  // Features and their specs.
  const pathOf = new Map<string, string>();
  const fresh: Item[] = [];
  for (const feature of of("Feature")) {
    const named = (feature.data["Mentioned in"] ?? "")
      .split(/[\n,;]/)
      .map((part) => part.trim().replace(/^`|`$/g, "").replace(/#.*/, ""))
      .filter((part) => part.endsWith(".md"));
    const kept = readable(isSpec(state.links[feature.id]?.path));
    const path = kept ?? named.find((name) => readable(isSpec(name)));
    if (path) {
      pathOf.set(feature.id, path);
      links[feature.id] = { path };
    } else if (!named.length && !state.links[feature.id]) fresh.push(feature);
  }
  const names = folder.list(folder.specs);
  const single =
    names.filter((name) => /^\d{2,5}-.*\.md$/.test(name)).length >
    names.filter((name) => /^\d{2,5}-(?!.*\.md$)/.test(name)).length;
  const tasksOf = (spec: string) =>
    single ? spec : spec.replace(/[^/]+$/, "tasks.md");

  const tickets = of("Ticket");
  const criteriaOf = (ticket: Item) =>
    entries(
      (ticket.data[criteriaField] ?? "")
        .split("\n")
        .map((line) =>
          line.trim() && !/^\s*([-*+]|\d+[.)])\s/.test(line)
            ? "- " + line
            : line,
        )
        .join("\n"),
    ).filter(({ text }) => text.trim());
  const isNew = (ticket: Item) =>
    !state.links[ticket.id] && !sourceOf(ticket.data[details]);
  const source =
    (path: string, heading: string): RecordEdit["run"] =>
    (item) =>
      withData(
        item,
        details,
        [item.data[details], `Source: ${path}#${slug(heading)}`]
          .filter(Boolean)
          .join("\n\n"),
      );
  const mentioned =
    (path: string): RecordEdit["run"] =>
    (item) =>
      withData(
        item,
        "Mentioned in",
        [path, item.data["Mentioned in"]].filter(Boolean).join("\n"),
      );

  for (const feature of fresh) {
    const mine = tickets.filter(
      (ticket) =>
        ticket.data.Feature === feature.id &&
        isNew(ticket) &&
        ![...finished, ...closed].includes(ticket.data.Status),
    );
    const digits = number(folder.specs);
    const name = digits + "-" + slug(feature.title);
    const file = single ? name + ".md" : name + "/spec.md";
    const path = folder.specs + "/" + file;
    const from = template(folder.specs, single ? "template.md" : "spec.md");
    let text = from
      ? folder.read(from)!
      : "# Title\n\nStatus: Draft\n\n## Problem\n\n## Acceptance criteria\n\n## Open decisions\n";
    const status = statusOf(text) ?? "Draft";
    text = titled(text, digits, feature.title);
    if (feature.data.Description) {
      const goal = /problem|request|summary|overview|goal|purpose|why/i;
      const first = section(text, goal) ? goal : /./;
      text = fillSection(text, first, paragraphs(feature.data.Description));
    }
    const wanted = mine
      .flatMap(criteriaOf)
      .filter((x, i, all) => all.findIndex((y) => same(x.text, y.text)) === i);
    if (wanted.length) {
      const boxes = section(text, criteriaHeading)?.lines.some((line) =>
        /^\s*- \[ \]/.test(line),
      );
      text = fillSection(
        text,
        criteriaHeading,
        wanted
          .map(({ text }, i) =>
            boxes
              ? "- [ ] " + oneLine(text)
              : `- **AC${i + 1}** ${oneLine(text)}`,
          )
          .join("\n"),
      );
    }
    const tasks = mine.map(({ title }) => "- [ ] " + oneLine(title));
    const files: FileEdit[] = [];
    const add = (path: string, content: string) =>
      files.push({
        path,
        run: (now) => (now === undefined ? content : undefined),
      });
    let heading = "Tasks";
    if (single && tasks.length)
      text = appendItem(text, taskHeading, tasks, heading);
    add(path, text.trimEnd() + "\n");
    if (!single) {
      const base = folder.specs + "/" + name + "/";
      const list = template(folder.specs, "tasks.md");
      const given = list && folder.read(list)!;
      heading = /^# (.*)$/m.exec(given ?? "")?.[1] ?? "Delivery tasks";
      if (tasks.length)
        add(base + "tasks.md", `# ${heading}\n\n${tasks.join("\n")}\n`);
      else if (given) add(base + "tasks.md", given);
      const sheet = template(folder.specs, "plan.md");
      if (sheet) add(base + "plan.md", folder.read(sheet)!);
    }
    changes.push({
      ...{ id: "feature:" + feature.id, kind: "feature", title: feature.title },
      ...{ record: { id: feature.id, kind: "Feature" }, path },
      file: fileSide(
        [
          ...files,
          ...indexed(folder.specs, digits, file, feature.title, status),
        ],
        [
          { id: feature.id, run: mentioned(path) },
          ...mine.map(({ id }) => ({
            id,
            run: source(tasksOf(path), heading),
          })),
        ],
      ),
    });
  }

  // Tasks of tickets. Certain matches come first, so a guess cannot take them.
  const parsed = new Map<string, Entry[]>();
  const read = (path: string) => {
    if (!parsed.has(path)) parsed.set(path, entries(folder.read(path) ?? ""));
    return parsed.get(path)!;
  };
  const taskEntries = (path: string) =>
    read(path).filter(
      (entry) =>
        entry.done !== undefined &&
        !below(entry, criteriaHeading) &&
        !below(entry, openHeading),
    );
  type Found = { path: string; entry: Entry; guessed?: boolean };
  const taskOf = new Map<string, Found>();
  const taken = new Set<Entry>();
  const placed = tickets.flatMap((ticket) => {
    const spec = pathOf.get(ticket.data.Feature ?? "");
    if (!spec) return [];
    const from = readable(isSpec(sourceOf(ticket.data[details])));
    const kept = readable(isSpec(state.links[ticket.id]?.path));
    const paths = [...new Set([kept, tasksOf(spec), from])].filter(
      (path): path is string => !!readable(path),
    );
    return [{ ticket, spec, paths }];
  });
  for (const sure of [true, false])
    for (const { ticket, paths } of placed) {
      if (taskOf.has(ticket.id)) continue;
      const old = state.links[ticket.id]?.task;
      const words = [ticket.title, ticket.data[details] ?? ""].join("\n");
      for (const path of paths) {
        const open = taskEntries(path).filter((entry) => !taken.has(entry));
        const code = old && entries("- " + old.text)[0]?.code;
        const entry = sure
          ? ((old &&
              open.find((x) =>
                same((x.code ?? "") + " " + x.text, old.text),
              )) ??
            (code && open.find((x) => x.code === code)) ??
            open.find((x) => same(x.text, ticket.title)))
          : isNew(ticket)
            ? undefined
            : closest(
                words,
                open.filter((x) => !x.done),
              );
        if (!entry) continue;
        taken.add(entry);
        taskOf.set(ticket.id, { path, entry, guessed: !sure && !old });
        break;
      }
    }
  const codes = new Map<string, number>();
  for (const { ticket, spec, paths } of placed) {
    const record = { id: ticket.id, kind: ticket.kind };
    const base = { title: ticket.title, record };
    const old = state.links[ticket.id];
    const found = taskOf.get(ticket.id);
    const status = ticket.data.Status;
    const link: Link = { path: found?.path ?? old?.path ?? paths[0] ?? spec };
    if (old?.task) link.task = old.task;

    if (found) {
      const { path, entry, guessed } = found;
      const l = undecided.includes(status) ? null : finished.includes(status);
      const f = entry.done!;
      const text = [entry.code, plain(entry.text)].filter(Boolean).join(" ");
      const before = old?.task;
      const agrees = l === null || l === f;
      if (!agrees) {
        const here = !before || before.l !== l;
        const there = !before || before.f !== f;
        const proof = said("Evidence|Verified", [
          ...comments(ticket.id),
          ticket.data[details] ?? "",
        ]);
        const after = f ? "Developed" : "Developing";
        changes.push({
          ...{
            ...base,
            id: "status:" + ticket.id,
            kind: "status",
            path,
            guessed,
          },
          file:
            here || !there
              ? fileSide(
                  [
                    swap(path, entry, (all) => [
                      ...ticked(all, entry, l),
                      ...(l && proof
                        ? [
                            " ".repeat(entry.indent + 2) +
                              "- Evidence: " +
                              proof,
                          ]
                        : []),
                    ]),
                  ],
                  [],
                  l && !proof ? "evidence" : undefined,
                )
              : undefined,
          literalo:
            there || !here
              ? recordSide(ticket, "Status", status, after, (item) =>
                  withData(item, "Status", after),
                )
              : undefined,
        });
      }
      const equal = same(ticket.title, entry.text);
      const agreed =
        before &&
        same(before.title, entries("- " + before.text)[0]?.text ?? "");
      if (agreed && !equal) {
        const here = !same(before.title, ticket.title);
        const there = !same(before.text, text);
        changes.push({
          ...{ ...base, id: "title:" + ticket.id, kind: "title", path },
          file: here
            ? fileSide([
                swap(path, entry, (all) => reworded(all, entry, ticket.title)),
              ])
            : undefined,
          literalo: there
            ? recordSide(
                ticket,
                "Name",
                ticket.title,
                plain(entry.text),
                (item) => ({
                  ...item,
                  title: plain(entry.text),
                }),
              )
            : undefined,
        });
      }
      const words = agreed && !equal ? before : { title: ticket.title, text };
      if (agrees) link.task = { title: words.title, text: words.text, l, f };
      else if (before)
        link.task = { ...before, title: words.title, text: words.text };
    } else if (isNew(ticket) && ![...finished, ...closed].includes(status)) {
      const path = tasksOf(spec);
      const known = readable(path) ? taskEntries(path) : [];
      const like = known.findLast(({ code }) => code?.startsWith("T"));
      let lead = "- [ ] ";
      if (like && known.filter(({ code }) => code).length * 2 >= known.length) {
        const next =
          codes.get(path) ??
          Math.max(
            ...known.map(({ code }) =>
              Number(/\d+$/.exec(code ?? "")?.[0] ?? 0),
            ),
          ) + 1;
        codes.set(path, next + 1);
        lead = like.lead
          .replace(/\[[xX]\]/, "[ ]")
          .replace(/\0$/, "")
          .replace(/T-?\d+/, (code) =>
            code.replace(/\d+/, (digits) =>
              String(next).padStart(digits.length, "0"),
            ),
          );
        if (lead.split("**").length === 2) lead = lead.trimEnd() + "** ";
      }
      const last = known[known.length - 1];
      const heading = last?.headings.at(-1) ?? "Tasks";
      const line = lead + oneLine(ticket.title);
      const place = last
        ? new RegExp("^" + RegExp.escape(heading) + "$")
        : taskHeading;
      changes.push({
        ...{ ...base, id: "ticket:" + ticket.id, kind: "ticket", path },
        file: fileSide(
          [
            {
              path,
              run(now) {
                if (now === undefined)
                  return single ? undefined : `# Delivery tasks\n\n${line}\n`;
                const list = entries(now).filter(
                  (x) =>
                    x.done !== undefined &&
                    !x.indent &&
                    !below(x, criteriaHeading) &&
                    !below(x, openHeading) &&
                    (!last || place.test(x.headings.at(-1) ?? "")),
                );
                if (!list.length)
                  return single
                    ? appendItem(now, taskHeading, [line], "Tasks")
                    : now.trimEnd() + "\n\n" + line + "\n";
                const lines = now.split("\n");
                lines.splice(list[list.length - 1].last, 0, line);
                return lines.join("\n");
              },
            },
          ],
          [{ id: ticket.id, run: source(path, heading) }],
        ),
      });
    }

    // Criteria of the ticket and those of the spec.
    const given = read(spec).filter((entry) => below(entry, criteriaHeading));
    const top = Math.min(...given.map(({ indent }) => indent));
    const targets = given.filter(({ indent }) => indent === top);
    const pairs: Pair[] = [];
    const wanted = criteriaOf(ticket);
    const spoken = (entry: Entry) =>
      [entry.code, plain(entry.text)].filter(Boolean).join(" ");
    const olds = [...(old?.criteria ?? [])];
    const codeOf = (text: string) => entries("- " + text)[0]?.code;
    const bases = wanted.map((wish) => {
      const at = olds.findIndex(
        ({ l }) => l === spoken(wish) || (wish.code && codeOf(l) === wish.code),
      );
      return at < 0 ? undefined : olds.splice(at, 1)[0];
    });
    wanted.forEach((wish, i) => {
      if (bases[i] || wish.code) return;
      const like = closest(
        wish.text,
        olds.map((pair) => ({ pair, text: pair.l })),
      );
      if (like) bases[i] = olds.splice(olds.indexOf(like.pair), 1)[0];
    });
    wanted.forEach((wish, i) => {
      const before = bases[i];
      const code = wish.code ?? (before && codeOf(before.f));
      const target =
        (code && targets.find((entry) => entry.code === code)) ??
        targets.find((entry) => before && spoken(entry) === before.f) ??
        targets.find((entry) => same(entry.text, wish.text));
      const id = `criterion:${ticket.id}:${wish.code ?? sum(before?.l ?? wish.text).slice(0, 12)}`;
      if (!target) {
        // Tickets from files may hold criteria in other words. These stay.
        if (before) return void pairs.push(before);
        if (sourceOf(ticket.data[details]) && !old) return;
        const last = targets[targets.length - 1];
        const digits = targets.flatMap(
          (x) => /\d+$/.exec(x.code ?? "")?.[0] ?? [],
        );
        const next =
          codes.get(spec + "#") ?? Math.max(0, ...digits.map(Number)) + 1;
        let lead = last?.done === undefined ? "- " : "- [ ] ";
        if (last?.code) {
          codes.set(spec + "#", next + 1);
          lead = last.lead
            .replace(/\[[xX]\]/, "[ ]")
            .replace(/\s*\0$/, "** ")
            .replace(/\d+(?=\D*$)/, String(next));
        }
        const line = lead + oneLine(wish.text);
        changes.push({
          ...{ ...base, id, kind: "criterion", path: spec },
          file: fileSide([
            {
              path: spec,
              run: (now) =>
                now === undefined
                  ? undefined
                  : appendItem(now, criteriaHeading, [line], criteriaField),
            },
          ]),
        });
        return;
      }
      if (same(wish.text, target.text))
        return void pairs.push({ l: spoken(wish), f: spoken(target) });
      const here = !before || before.l !== spoken(wish);
      const there = !before || before.f !== spoken(target);
      // Different words were fine before, and nobody changed them since.
      if (before) pairs.push(before);
      if (!here && !there) return;
      const lines = criteriaOf(ticket);
      changes.push({
        ...{ ...base, id, kind: "criterion", path: spec },
        file: here
          ? fileSide([
              swap(spec, target, (all) => reworded(all, target, wish.text)),
            ])
          : undefined,
        literalo: there
          ? recordSide(
              ticket,
              criteriaField,
              plain(wish.text),
              plain(target.text),
              (item) => {
                const value = item.data[criteriaField] ?? "";
                const now = criteriaOf(item).find(
                  (entry) => spoken(entry) === spoken(lines[i]),
                );
                if (!now) return;
                const all = value.split("\n");
                const box =
                  now.done === undefined
                    ? "- "
                    : now.done
                      ? "- [x] "
                      : "- [ ] ";
                const code = now.code ? now.code + ": " : "";
                all.splice(
                  now.start,
                  now.end - now.start,
                  box + code + oneLine(unlinked(target.text)),
                );
                return withData(item, criteriaField, all.join("\n"));
              },
            )
          : undefined,
      });
    });
    if (pairs.length) link.criteria = pairs;
    if (link.task || pairs.length) links[ticket.id] = link;
  }

  // Questions that got an answer.
  for (const talk of of("Discussion")) {
    const text = talk.data.Description ?? "";
    const path = readable(isSpec(state.links[talk.id]?.path ?? sourceOf(text)));
    const answer =
      path && said("Answer|Decision", [...comments(talk.id), text]);
    if (!path || !answer) continue;
    // What links to a record, or has the answer already, is not open.
    const open = read(path).filter(
      (entry) =>
        below(entry, openHeading) &&
        !entry.text.startsWith("[") &&
        !plain(entry.text).includes(plain(answer)),
    );
    const exact = open.find((entry) => same(entry.text, talk.title));
    const entry = exact ?? closest(talk.title + "\n" + text, open);
    if (!entry) continue;
    const question = oneLine(plain(entry.text));
    const before = linesOf(folder.read(path)!, entry);
    const files: FileEdit[] = [];
    const heading = entry.headings.find((name) => openHeading.test(name))!;
    const { records } = folder;
    if (records) {
      const digits = number(records);
      const name = digits + "-" + slug(talk.title) + ".md";
      const from = template(records, "template.md");
      let draft = from
        ? folder.read(from)!
        : "# ADR NNNN — Title\n\nStatus: Proposed\n\n## Context\n\n## Decision\n";
      draft = titled(draft, digits, talk.title).replace(
        /^(\W*Status\W*[:·—–-]\W*)[\p{L} |/,]+/mu,
        "$1Proposed",
      );
      const context = text
        .split("\n")
        .filter(
          (line) => !/^Source:/.test(line) && !said("Answer|Decision", [line]),
        )
        .join("\n")
        .trim();
      draft = fillSection(
        draft,
        /context|problem/i,
        paragraphs(context || question),
      );
      draft = fillSection(draft, /^decision|outcome/i, answer);
      const up = "../".repeat(path.split("/").length - 1);
      const target = records + "/" + name;
      files.push(
        { path: target, run: (now) => (now === undefined ? draft : undefined) },
        ...indexed(records, digits, name, talk.title, "Proposed"),
        {
          path,
          run: (now) =>
            now &&
            replaceLines(now, before, [
              `${" ".repeat(entry.indent)}- [ADR ${digits}](${up}${target}) is a draft for: ${question}`,
            ]),
        },
      );
    } else {
      const line = `- ${question.replace(/([^.?!:])$/, "$1:")} ${answer}`;
      const decisions = /^(?!.*open).*decisions/i;
      files.push({
        path,
        run(now) {
          if (now === undefined) return;
          // "Decisions and open questions" keeps both in one place.
          if (/decisions and/i.test(heading))
            return replaceLines(now, before, [line]);
          const rest = replaceLines(now, before, []);
          if (rest === undefined) return;
          if (section(rest, decisions))
            return appendItem(rest, decisions, [line], "Decisions");
          const all = rest.split("\n");
          const to = section(rest, openHeading)?.to ?? all.length;
          all.splice(
            to,
            0,
            ...(all[to - 1]?.trim() ? [""] : []),
            "## Decisions",
            "",
            line,
            "",
          );
          return all.join("\n").trimEnd() + "\n";
        },
      });
    }
    changes.push({
      ...{ id: "question:" + talk.id, kind: "question", title: talk.title },
      ...{ record: { id: talk.id, kind: "Discussion" }, path },
      ...{ guessed: !exact, file: fileSide(files) },
    });
  }
  return { changes, links };
}
