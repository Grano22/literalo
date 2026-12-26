import type { Reaction, ReactionChange } from "../../../../packages/shared";

/** One emoji at an object, and who chose it. */
export type Chosen = { emoji: string; names: string[]; mine: boolean };
type Waiting = { object: number; emoji: string; on: boolean };
type Person = { id: string; name: string };

/**
 * The reactions on one board. They belong to its record and not to the drawing,
 * so they are kept one by one. Those to objects that are not saved yet wait.
 */
export class Reactions {
  /** Shown at once, and forgotten when the record has them. */
  waiting: Waiting[] = [];
  /** The objects that others can find in the saved board. */
  saved: ReadonlySet<number> = new Set();
  private sending = Promise.resolve();
  constructor(
    private page: {
      /** What the record of the board says now. */
      known: () => Reaction[];
      me: () => Person | null;
      /** Returns an empty text when it is kept. */
      send: (change: ReactionChange) => Promise<string>;
      changed: () => void;
      failed: (problem: string) => void;
    },
  ) {}
  /** Every object with its reactions, in the order in which they came. */
  all() {
    const me = this.page.me();
    const found = new Map<number, Chosen[]>();
    const put = ({ object, emoji }: Waiting | Reaction, by?: Person) => {
      const list = found.get(object) ?? [];
      found.set(object, list);
      let entry = list.find((x) => x.emoji === emoji);
      if (!entry) list.push((entry = { emoji, names: [], mine: false }));
      entry.names.push(by?.name ?? "");
      if (by?.id === me?.id) entry.mine = true;
    };
    const waits = (x: Waiting | Reaction) =>
      this.waiting.some((y) => y.object === x.object && y.emoji === x.emoji);
    for (const x of this.page.known())
      if (x.by.id !== me?.id || !waits(x)) put(x, x.by);
    if (me) for (const x of this.waiting) if (x.on) put(x, me);
    return found;
  }
  /** Adds the own emoji to all objects, or takes it back when all have it. */
  toggle(objects: number[], emoji: string) {
    const all = this.all();
    const on = !objects.every((id) =>
      all.get(id)?.some((x) => x.emoji === emoji && x.mine),
    );
    const meant = new Set(objects);
    this.waiting = [
      ...this.waiting.filter((x) => !meant.has(x.object) || x.emoji !== emoji),
      ...objects.map((object) => ({ object, emoji, on })),
    ];
    this.page.changed();
    void this.send();
  }
  /** Sends what waits, one after another. */
  send() {
    return (this.sending = this.sending.then(async () => {
      for (;;) {
        const ready = this.waiting.filter((x) => this.saved.has(x.object));
        if (!ready.length) return;
        const [{ emoji, on }] = ready;
        const same = ready
          .filter((x) => x.emoji === emoji && x.on === on)
          .slice(0, 500);
        const objects = same.map((x) => x.object);
        const problem = await this.page.send({ objects, emoji, on });
        // What was changed again meanwhile is another entry and stays.
        const done = new Set(same);
        this.waiting = this.waiting.filter((x) => !done.has(x));
        this.page.changed();
        if (problem) this.page.failed(problem);
      }
    }));
  }
}
