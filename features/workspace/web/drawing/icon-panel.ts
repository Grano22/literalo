import {
  Component,
  computed,
  effect,
  input,
  output,
  resource,
  signal,
  untracked,
} from "@angular/core";
import { label } from "../labels";
import { catalog, type Part } from "./catalog";
import { iconPicture, iconSets, loadIcon, namesOf, search } from "./icons";

/** The type of what is dragged from a panel onto the board. */
export const partType = "application/x-literalo-part";
const page = 60;
type Entry = { key: string; name: string; part: Part };

/** Icons and architecture components to choose from. */
@Component({
  selector: "lit-icon-panel",
  template: `
    <div class="choices" role="group" aria-label="Kind" i18n-aria-label>
      <button
        type="button"
        [attr.aria-pressed]="!all()"
        (click)="show(false)"
        i18n
      >
        Components
      </button>
      <button
        type="button"
        [attr.aria-pressed]="all()"
        (click)="show(true)"
        i18n
      >
        Icons
      </button>
    </div>
    <input
      #field
      type="search"
      class="form-input"
      aria-label="Search"
      i18n-aria-label
      placeholder="Search…"
      i18n-placeholder
      [value]="query()"
      (input)="query.set(field.value); most.set(page)"
    />
    <select
      #from
      class="form-select"
      aria-label="Library"
      i18n-aria-label
      [value]="group()"
      (change)="group.set(from.value); most.set(page)"
    >
      <option value="" i18n>All libraries</option>
      @for (x of groups(); track x.id) {
        <option [value]="x.id">{{ x.name }}</option>
      }
    </select>
    @if (!all()) {
      <ng-content />
    }
    <ul class="part-list" [class.named]="!all()">
      @for (x of shown(); track x.key) {
        <li>
          <button
            type="button"
            draggable="true"
            [title]="x.name"
            [attr.aria-label]="x.name"
            [attr.aria-pressed]="
              chosen()?.icon === x.part.icon && chosen()?.name === x.part.name
            "
            (click)="pick.emit(x.part)"
            (dblclick)="insert.emit(x.part)"
            (keydown.enter)="insert.emit(x.part); $event.preventDefault()"
            (dragstart)="drag($event, x.part)"
          >
            @if (pictures().get(x.key + color()); as picture) {
              <img
                alt=""
                width="34"
                height="34"
                draggable="false"
                [src]="picture"
              />
            } @else {
              <span class="part-gap"></span>
            }
            @if (!all()) {
              <span>{{ x.name }}</span>
            }
          </button>
        </li>
      }
    </ul>
    @if (!shown().length) {
      <p class="hint" role="status">
        @if (names.isLoading()) {
          <ng-container i18n>Loading…</ng-container>
        } @else if (names.error()) {
          <ng-container i18n>The icons could not be loaded.</ng-container>
        } @else {
          <ng-container i18n>Nothing has this name.</ng-container>
        }
      </p>
    }
    @if (found().length > most()) {
      <button
        type="button"
        class="soft"
        (click)="most.set(most() + 2 * page)"
        i18n
      >
        Show more
      </button>
    }
    <p class="hint">
      <ng-container i18n
        >Drag one onto the board, or choose it and click there. Names and logos
        belong to their owners.</ng-container
      >
    </p>
    <a
      class="part-license"
      href="/library/licenses.txt"
      target="_blank"
      rel="noopener"
      i18n
      >Licenses</a
    >
  `,
})
export class IconPanel {
  chosen = input<Partial<Part>>();
  color = input("#17302a");
  pick = output<Part>();
  /** Puts it into the middle at once. */
  insert = output<Part>();
  page = page;
  all = signal(false);
  query = signal("");
  group = signal("");
  most = signal(page);
  groups = computed(() =>
    this.all()
      ? iconSets.map(({ id, name }) => ({ id: id as string, name }))
      : catalog.map(({ id }) => ({ id, name: label(id) })),
  );
  /** The names of the sets come from the server, those of components are here. */
  names = resource({
    params: () => (this.all() ? { group: this.group() } : undefined),
    loader: async ({ params: { group } }) => {
      const sets = iconSets.filter(({ id }) => !group || id === group);
      const lists = await Promise.all(sets.map(({ id }) => namesOf(id)));
      return sets.map(({ id }, i) => ({ id, names: lists[i] }));
    },
  });
  found = computed((): Entry[] => {
    const query = this.query().trim();
    if (!this.all()) {
      const words = query.toLowerCase().split(/\s+/);
      const rank = (name: string) =>
        query && !name.toLowerCase().startsWith(words[0]) ? 1 : 0;
      return (
        catalog
          .filter(({ id }) => !this.group() || id === this.group())
          .flatMap(({ id, parts, spoken }) =>
            parts.map((part) => {
              const name = spoken ? label(part.name) : part.name;
              const texts = [id, label(id), name, part.name, part.also];
              const all = texts.join(" ").toLowerCase();
              return { key: id + part.name, name, all, part };
            }),
          )
          .filter(({ all }) => words.every((x) => all.includes(x)))
          // Names come before what is only found by other words.
          .sort((a, b) => rank(a.name) - rank(b.name))
          .map(({ key, name, part }) => ({
            key,
            name,
            part: { ...part, name },
          }))
      );
    }
    // One of each set in turn, so that no set hides the others.
    const lists = (this.names.value() ?? []).map(({ id, names }) =>
      search(names, query).map((name) => ({
        key: id + ":" + name,
        name: name.replaceAll("-", " "),
        part: { icon: id + ":" + name, name: "" },
      })),
    );
    const mixed: Entry[] = [];
    const longest = Math.max(0, ...lists.map((x) => x.length));
    for (let i = 0; i < longest && mixed.length < 3000; i++)
      for (const list of lists) if (list[i]) mixed.push(list[i]);
    return mixed;
  });
  shown = computed(() => this.found().slice(0, this.most()));
  /** The pictures that are ready, by entry and color. */
  pictures = signal<ReadonlyMap<string, string>>(new Map());
  constructor() {
    effect(() => {
      const color = this.color();
      const known = untracked(this.pictures);
      const missing = this.shown().filter(({ key }) => !known.has(key + color));
      if (missing.length) void this.load(missing, color);
    });
  }
  private async load(entries: Entry[], color: string) {
    const found = await Promise.all(
      entries.map(async ({ key, part }) => {
        const data = await loadIcon(part.icon).catch(() => undefined);
        const look = { color, tile: part.tile };
        return data ? ([[key + color, iconPicture(data, look)]] as const) : [];
      }),
    );
    this.pictures.update((all) => new Map([...all, ...found.flat()]));
  }
  show(all: boolean) {
    this.all.set(all);
    this.group.set("");
    this.most.set(page);
  }
  drag(event: DragEvent, part: Part) {
    event.dataTransfer!.setData(partType, JSON.stringify(part));
    event.dataTransfer!.effectAllowed = "copy";
  }
}
