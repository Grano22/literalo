import {
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChildren,
} from "@angular/core";
import { treeOf, type Topic } from "../../../../../packages/shared/mind";
import { found } from "./change";
import type { Mind } from "./session";

type Row = {
  topic: Topic;
  level: number;
  place: number;
  count: number;
  /** Whether its children are shown. Without children there is nothing to say. */
  open?: boolean;
};
const page = 300;
/** The topics as a tree that works with keys and screen readers. */
@Component({
  selector: "lit-mind-outline",
  template: `
    <input
      #search
      type="search"
      class="form-input"
      aria-label="Search topics"
      i18n-aria-label
      placeholder="Search…"
      i18n-placeholder
      [value]="query()"
      (input)="query.set(search.value); most.set(page)"
    />
    @if (query().trim()) {
      <p class="hint" role="status" i18n>Topics found: {{ rows().length }}</p>
    }
    <ul
      class="mind-outline"
      role="tree"
      aria-label="Topics"
      i18n-aria-label
      aria-multiselectable="true"
      (keydown)="key($event)"
    >
      @for (x of rows().slice(0, most()); track x.topic.id) {
        <li
          #item
          role="treeitem"
          [id]="'topic-' + x.topic.id"
          [attr.aria-level]="x.level"
          [attr.aria-posinset]="x.place"
          [attr.aria-setsize]="x.count"
          [attr.aria-expanded]="x.open ?? null"
          [attr.aria-selected]="chosen().has(x.topic.id)"
          [tabindex]="x.topic.id === current() ? 0 : -1"
          [style.padding-left.px]="8 + (x.level - 1) * 14"
          (click)="choose(x.topic.id)"
          (dblclick)="write.emit(x.topic.id)"
          (focus)="at.set(x.topic.id)"
        >
          <span
            class="mind-twist"
            aria-hidden="true"
            (click)="$event.stopPropagation(); twist(x)"
            >{{ x.open === undefined ? "•" : x.open ? "▾" : "▸" }}</span
          >
          @if (x.topic.done !== undefined) {
            <span class="mind-done" aria-hidden="true"
              >{{ x.topic.done }}%</span
            >
          }
          <span>{{ x.topic.text || untitled }}</span>
        </li>
      }
    </ul>
    @if (rows().length > most()) {
      <button type="button" class="soft" (click)="most.set(most() + page)" i18n>
        Show more
      </button>
    }
  `,
})
export class MindOutline {
  mind = input.required<Mind>();
  chosen = input.required<ReadonlySet<number>>();
  /** Chooses a topic on the map. */
  reach = output<number>();
  fold = output<number>();
  write = output<number>();
  untitled = $localize`Untitled`;
  page = page;
  most = signal(page);
  query = signal("");
  at = signal(0);
  private items = viewChildren<ElementRef<HTMLElement>>("item");
  rows = computed((): Row[] => {
    const mind = this.mind();
    const query = this.query();
    if (query.trim()) {
      const all = found(mind, query);
      return all.map((topic, i) => ({
        topic,
        level: 1,
        place: i + 1,
        count: all.length,
      }));
    }
    const tree = treeOf(mind.topics);
    const rows: Row[] = [];
    const add = (list: Topic[], level: number) =>
      list.forEach((topic, i) => {
        const kids = [...tree.kids(topic.id), ...tree.sums(topic.id)];
        const open = kids.length ? !topic.folded : undefined;
        rows.push({ topic, level, place: i + 1, count: list.length, open });
        if (open) add(kids, level + 1);
      });
    add([mind.topics[0], ...tree.loose], 1);
    return rows;
  });
  /** One row can be reached with Tab, the arrow keys lead to the others. */
  current = computed(() => {
    const rows = this.rows();
    const known = (id: number) => rows.some((x) => x.topic.id === id);
    const [chosen] = this.chosen();
    return known(this.at())
      ? this.at()
      : known(chosen)
        ? chosen
        : rows[0]?.topic.id;
  });
  choose(id: number) {
    this.at.set(id);
    this.reach.emit(id);
  }
  twist({ topic, open }: Row) {
    if (open !== undefined && topic !== this.mind().topics[0])
      this.fold.emit(topic.id);
  }
  key(event: KeyboardEvent) {
    const rows = this.rows().slice(0, this.most());
    const place = rows.findIndex((x) => x.topic.id === this.current());
    const row = rows[place];
    if (!row) return;
    const go = (to: number) => {
      const next = Math.min(rows.length - 1, Math.max(0, to));
      this.at.set(rows[next].topic.id);
      this.items()[next]?.nativeElement.focus();
    };
    const above = () =>
      go(rows.findLastIndex((x, i) => i < place && x.level < row.level));
    const run = {
      ArrowDown: () => go(place + 1),
      ArrowUp: () => go(place - 1),
      Home: () => go(0),
      End: () => go(rows.length - 1),
      ArrowRight: () => (row.open === false ? this.twist(row) : go(place + 1)),
      ArrowLeft: () => (row.open ? this.twist(row) : above()),
      Enter: () => this.choose(row.topic.id),
      " ": () => this.choose(row.topic.id),
      F2: () => this.write.emit(row.topic.id),
    }[event.key];
    if (!run) return;
    event.preventDefault();
    event.stopPropagation();
    run();
  }
}
