import { signal } from "@angular/core";
import {
  maxAssetSize,
  isDropped,
  stages,
  type Item,
} from "../../../../../packages/shared";
import {
  treeOf,
  type MindData,
  type Topic,
} from "../../../../../packages/shared/mind";
import { Staging } from "../../assets/staging";
import type { Workspace } from "../../workspace";
import { cardOf, only } from "../cards";
import type { Editor } from "../editor";
import { loadImage, shrunk, sizeOf } from "../images";
import { boundsOf, cornersOf, type Point } from "../path";
import { patch } from "./change";
import {
  fromText,
  readMinds,
  toMarkdown,
  toOpml,
  toText,
  toXmind,
  type Brought,
} from "./files";
import { layoutOf, settled } from "./layout";
import type { Export } from "./panel";
import type { Mind } from "./session";

type Page = {
  store: Workspace;
  project: () => Item;
  pictureOf: (asset: string) => { address: string; type: string } | undefined;
  say: (message: string) => void;
  added: () => void;
};
const mostPictures = 50;
/** What a mind map takes from and gives to files and the project. */
export class MindDesk {
  problem = signal("");
  busy = signal(false);
  constructor(
    private editor: Editor,
    private page: Page,
  ) {}

  // Into the board
  add(map: MindData, point?: Point) {
    this.problem.set("");
    this.page.say("");
    const { view } = this.editor;
    // Nobody could read a map that is added to a far view.
    if (view.scale < 0.4) view.zoom(1);
    const id = this.editor.addMind(map, point);
    this.page.added();
    return id;
  }
  fromText(text: string, point?: Point) {
    const brought = fromText(text, this.page.project().title);
    if (brought) return this.place(brought, point);
    this.problem.set($localize`Enter at least one line.`);
  }
  async open(files: File[], point?: Point) {
    this.problem.set("");
    for (const file of files) {
      let maps: Brought[] = [];
      try {
        maps = await readMinds(file);
      } catch {}
      if (!maps.length)
        this.problem.set(
          $localize`${file.name}:file: holds no mind map that can be read.`,
        );
      for (const map of maps) {
        await this.place(map, point);
        // The next one gets a place of its own.
        point = undefined;
      }
    }
    if (this.problem()) this.page.say(this.problem());
  }
  private async place({ mind, pictures, lost }: Brought, point?: Point) {
    const id = this.add(
      { structure: "balanced", theme: "meadow", ...mind },
      point,
    );
    const wanted = pictures.slice(0, mostPictures);
    let left = lost + pictures.length - wanted.length;
    for (const { topic, file } of wanted) {
      this.page.say($localize`Adding pictures…`);
      const staging = new Staging(this.page.store);
      await staging.add([await shrunk(file, maxAssetSize)]);
      const [asset] = await staging.save(this.page.project().id, {});
      if (!asset || !(await this.show(id, topic, asset))) left++;
    }
    this.page.say(
      left
        ? $localize`The map is on the board. Left out: ${left}:count:`
        : $localize`The map is on the board.`,
    );
  }
  /** Puts a picture on a topic, without a step of its own. */
  private async show(id: number, topic: number, asset: string) {
    const image = await this.sized(asset);
    const piece = this.editor.scene.get(id);
    if (!image || piece?.type !== "mind") return false;
    this.editor.scene.adjust(settled(patch(piece, [topic], { image }), piece));
    return true;
  }
  private async sized(asset: string) {
    const { address = "" } = this.page.pictureOf(asset) ?? {};
    const image = await loadImage(address).catch(() => undefined);
    if (!image) return;
    const { width, height } = sizeOf(image);
    const by = Math.min(1, 180 / Math.max(width, height));
    const side = (x: number) => Math.max(8, Math.round(x * by));
    return { asset, width: side(width), height: side(height) };
  }
  async picture(asset?: string) {
    const image = asset ? await this.sized(asset) : undefined;
    if (asset && !image)
      return this.page.say($localize`A picture could not be shown.`);
    this.editor.mind.set({ image });
  }
  /** Features as main topics, with their tickets below. */
  project(point?: Point) {
    const project = this.page.project();
    const items = this.page.store
      .items()
      .filter(({ parent }) => parent === project.id);
    const topics: Topic[] = [{ id: 1, text: project.title }];
    const put = (item: Item, parent: number) => {
      const status = stages.indexOf(item.data["Status"] as "Draft");
      const topic = {
        ...valuesOf(item),
        id: topics.length + 1,
        parent,
        record: item.id,
        // What is archived counts as done, and what was dropped does not count.
        ...(item.kind === "Ticket" &&
          !isDropped(item.data["Status"]) && {
            done:
              status < 0
                ? 100
                : Math.round((status / (stages.length - 1)) * 100),
          }),
      };
      topics.push(topic);
      return topic.id;
    };
    const tickets = items.filter(({ kind }) => kind === "Ticket");
    const features = items.filter(({ kind }) => kind === "Feature");
    for (const feature of features) {
      const id = put(feature, 1);
      for (const ticket of tickets)
        if (ticket.data["Feature"] === feature.id) put(ticket, id);
    }
    const others = tickets.filter(
      ({ data }) => !features.some(({ id }) => id === data["Feature"]),
    );
    if (others.length) {
      const id = topics.length + 1;
      topics.push({ id, parent: 1, text: $localize`Other tickets` });
      for (const ticket of others) put(ticket, id);
    }
    if (topics.length === 1)
      return this.problem.set(
        $localize`This project has no features or tickets yet.`,
      );
    this.add({ structure: "balanced", theme: "meadow", topics }, point);
  }

  // Records
  connect(item?: Item) {
    this.editor.mind.set(
      item ? { ...valuesOf(item), record: item.id } : { record: undefined },
    );
  }
  async ticket() {
    const { one } = this.editor.mind;
    if (!one || this.busy()) return;
    if (!one.text.trim()) return this.page.say($localize`Enter a title first.`);
    this.busy.set(true);
    const { text, note, assignee, from, to } = one;
    const problem = await this.page.store.create({
      kind: "Ticket",
      parent: this.page.project().id,
      title: text.replace(/\s+/g, " ").trim().slice(0, 200),
      data: only({
        Status: stages[0],
        "Comprehensive description": note,
        Assignee: assignee,
        From: from,
        To: to,
      }) as Item["data"],
    });
    this.busy.set(false);
    if (problem) return this.page.say(problem);
    const record = this.page.store.latest;
    if (this.editor.mind.one?.id === one.id) this.editor.mind.set({ record });
    this.page.say($localize`The ticket was created.`);
  }
  /** Topics say what their tickets and features say now. */
  follow() {
    const { scene } = this.editor;
    const items = new Map(this.page.store.items().map((x) => [x.id, x]));
    for (const piece of scene.all()) {
      if (piece.type !== "mind" || !piece.topics.some((x) => x.record))
        continue;
      let next: Mind = piece;
      for (const topic of piece.topics) {
        const item = items.get(topic.record ?? "");
        if (!item || this.editor.writing === piece.id) continue;
        const values = valuesOf(item);
        const keys = Object.keys(values) as (keyof typeof values)[];
        if (keys.some((x) => values[x] !== topic[x]))
          next = patch(next, [topic.id], values);
      }
      if (next !== piece) scene.adjust(settled(next, piece));
    }
  }
  /** Gives the ticket or feature the words that were written on the map. */
  async rename({ record, text }: Topic) {
    const title = text.replace(/\s+/g, " ").trim().slice(0, 200);
    const item = this.page.store.items().find(({ id }) => id === record);
    if (!item || item.title === title) return;
    const problem = title
      ? await this.page.store.change(
          item.id,
          (x) => x.title,
          (x, value) => (x.title = value),
          title,
        )
      : $localize`Enter a title first.`;
    if (problem) this.page.say(problem);
    this.follow();
  }

  // Out of the board
  async export(kind: Export) {
    const { piece } = this.editor.mind;
    if (!piece) return;
    const { topics } = piece;
    if (kind === "copy") {
      const done = await navigator.clipboard
        .writeText(toText(topics))
        .then(() => true)
        .catch(() => false);
      return this.page.say(
        done ? $localize`Copied.` : $localize`Copying is not allowed here.`,
      );
    }
    const name =
      topics[0].text
        .replace(/\s+/g, " ")
        .replace(/[/\\:*?"<>|]/g, "-")
        .trim()
        .slice(0, 100) || "map";
    const types = {
      xmind: "application/octet-stream",
      md: "text/markdown",
      opml: "text/x-opml",
      txt: "text/plain",
    };
    const content =
      kind === "xmind"
        ? toXmind(piece, await this.pictures(topics))
        : { md: toMarkdown(piece), opml: toOpml(piece), txt: toText(topics) }[
            kind
          ];
    const address = URL.createObjectURL(
      new Blob([content], { type: types[kind] }),
    );
    const link = document.createElement("a");
    link.href = address;
    link.download = name + "." + kind;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 10_000);
  }
  private async pictures(topics: Topic[]) {
    const all = new Map<
      string,
      { name: string; bytes: Uint8Array<ArrayBuffer> }
    >();
    for (const { image } of topics) {
      const found = image && this.page.pictureOf(image.asset);
      if (!found || all.has(image.asset)) continue;
      const response = await fetch(found.address).catch(() => undefined);
      if (!response?.ok) continue;
      const ending = found.type.split("/")[1].replace("+xml", "");
      const bytes = new Uint8Array(await response.arrayBuffer());
      all.set(image.asset, { name: image.asset + "." + ending, bytes });
    }
    return all;
  }
}
/** What a topic takes from its ticket or feature. */
function valuesOf(item: Item): Pick<Topic, "text"> & Partial<Topic> {
  const { from, to, assignee } = cardOf(item);
  return item.kind === "Ticket"
    ? { text: item.title, from, to, assignee }
    : { text: item.title };
}
