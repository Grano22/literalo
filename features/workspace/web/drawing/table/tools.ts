import { Component, input, LOCALE_ID, inject, output } from "@angular/core";
import { Icon, Swatches, type IconName, type Swatch } from "../parts";
import type { Align } from "../text";
import type { TableSession } from "./session";

export type TableMenu = "row" | "column" | "cell";
type Action = {
  name: string;
  icon: IconName;
  run: (session: TableSession) => void;
  /** Whether it is on, for those that can be switched. */
  on?: (session: TableSession) => boolean;
  /** Often done several times, so the menu stays. */
  again?: true;
};

/** Everything that can be done with the chosen rows, columns and cells. */
@Component({
  selector: "lit-table-tools",
  imports: [Icon, Swatches],
  template: `
    @for (menu of menus; track menu.id) {
      <div class="board-menu">
        <button
          type="button"
          [attr.aria-expanded]="open() === menu.id"
          (click)="toggle.emit(menu.id)"
        >
          <lit-icon [name]="menu.icon" />
          {{ menu.name }}
        </button>
        @if (open() === menu.id) {
          <div class="board-pop table-menu">
            @for (x of menu.actions; track x.name) {
              <button
                type="button"
                [attr.aria-pressed]="x.on ? x.on(session()) : null"
                (click)="run(menu.id, x)"
              >
                <lit-icon [name]="x.icon" />
                {{ x.name }}
              </button>
            }
          </div>
        }
      </div>
    }
    @if (!session().single) {
      <button type="button" (click)="act.emit(merge)">
        <lit-icon name="merge" />
        <ng-container i18n>Merge</ng-container>
      </button>
    }
    @if (session().merged) {
      <button type="button" (click)="act.emit(split)">
        <lit-icon name="split" />
        <ng-container i18n>Split</ng-container>
      </button>
    }
    <div class="board-menu">
      <button
        type="button"
        [attr.aria-expanded]="open() === 'cell'"
        (click)="toggle.emit('cell')"
      >
        <lit-icon name="fill" />
        <ng-container i18n>Look</ng-container>
      </button>
      @if (open() === "cell") {
        <div class="board-pop">
          <lit-swatches
            name="Fill"
            i18n-name
            empty="Automatic"
            i18n-empty
            [colors]="fills()"
            [value]="session().lookOf().fill"
            (pick)="style({ fill: $event || undefined })"
          />
          <div
            class="choices"
            role="group"
            aria-label="Text style"
            i18n-aria-label
          >
            <button
              type="button"
              class="icon-button"
              title="Bold"
              i18n-title
              aria-label="Bold"
              i18n-aria-label
              [attr.aria-pressed]="!!session().lookOf().bold"
              (click)="
                style({ bold: session().lookOf().bold ? undefined : true })
              "
            >
              <lit-icon name="bold" />
            </button>
            <button
              type="button"
              class="icon-button"
              title="Italic"
              i18n-title
              aria-label="Italic"
              i18n-aria-label
              [attr.aria-pressed]="!!session().lookOf().italic"
              (click)="
                style({ italic: session().lookOf().italic ? undefined : true })
              "
            >
              <lit-icon name="italic" />
            </button>
            @for (x of aligns; track x.value) {
              <button
                type="button"
                class="icon-button"
                [title]="x.name"
                [attr.aria-label]="x.name"
                [attr.aria-pressed]="session().lookOf().align === x.value"
                (click)="style({ align: x.value })"
              >
                <lit-icon [name]="x.icon" />
              </button>
            }
          </div>
          <lit-swatches
            name="Text color"
            i18n-name
            empty="Automatic"
            i18n-empty
            [colors]="colors()"
            [value]="session().lookOf().color"
            (pick)="style({ color: $event || undefined })"
          />
        </div>
      }
    </div>
  `,
})
export class TableTools {
  private locale = inject(LOCALE_ID);
  session = input.required<TableSession>();
  /** Changes with every step, because the session stays the same object. */
  revision = input<unknown>();
  open = input<string | null>();
  colors = input.required<Swatch[]>();
  fills = input.required<Swatch[]>();
  toggle = output<TableMenu>();
  act = output<(session: TableSession) => void>();
  merge = (session: TableSession) => session.merge();
  split = (session: TableSession) => session.split();
  aligns: { value: Align; name: string; icon: IconName }[] = [
    { value: "left", name: $localize`Text to the left`, icon: "textLeft" },
    {
      value: "center",
      name: $localize`Text in the center`,
      icon: "textMiddle",
    },
    { value: "right", name: $localize`Text to the right`, icon: "textRight" },
  ];
  menus: { id: TableMenu; name: string; icon: IconName; actions: Action[] }[] =
    [
      {
        id: "row",
        name: $localize`Row`,
        icon: "row",
        actions: [
          {
            name: $localize`Insert above`,
            icon: "above",
            run: (x) => x.insert("above"),
          },
          {
            name: $localize`Insert below`,
            icon: "below",
            run: (x) => x.insert("below"),
          },
          {
            name: $localize`Insert a subheader above`,
            icon: "title",
            run: (x) => x.insert("title"),
          },
          {
            name: $localize`Move up`,
            icon: "up",
            run: (x) => x.shift("rows", -1),
            again: true,
          },
          {
            name: $localize`Move down`,
            icon: "lower",
            run: (x) => x.shift("rows", 1),
            again: true,
          },
          {
            name: $localize`Strong line below`,
            icon: "rowrule",
            run: (x) => x.rule("rows"),
            on: ({ area, piece }) => !!piece?.rows[area?.bottom ?? 0].rule,
          },
          {
            name: $localize`Subheader row`,
            icon: "title",
            run: (x) => x.title(),
            on: ({ area, piece }) => !!piece?.rows[area?.top ?? 0].sub,
          },
          {
            name: $localize`Delete row`,
            icon: "delete",
            run: (x) => x.remove("rows"),
          },
        ],
      },
      {
        id: "column",
        name: $localize`Column`,
        icon: "column",
        actions: [
          {
            name: $localize`Insert left`,
            icon: "before",
            run: (x) => x.insert("left"),
          },
          {
            name: $localize`Insert right`,
            icon: "after",
            run: (x) => x.insert("right"),
          },
          {
            name: $localize`Move left`,
            icon: "start",
            run: (x) => x.shift("columns", -1),
            again: true,
          },
          {
            name: $localize`Move right`,
            icon: "end",
            run: (x) => x.shift("columns", 1),
            again: true,
          },
          {
            name: $localize`Strong line at the right`,
            icon: "columnrule",
            run: (x) => x.rule("columns"),
            on: ({ area, piece }) => !!piece?.columns[area?.right ?? 0].rule,
          },
          {
            name: $localize`Sort A to Z`,
            icon: "sort",
            run: (x) => x.sort(false, this.locale),
          },
          {
            name: $localize`Sort Z to A`,
            icon: "sortback",
            run: (x) => x.sort(true, this.locale),
          },
          {
            name: $localize`As wide as the text`,
            icon: "fitwidth",
            run: (x) => x.fit(),
          },
          {
            name: $localize`Same widths`,
            icon: "across",
            run: (x) => x.even(),
          },
          {
            name: $localize`Delete column`,
            icon: "delete",
            run: (x) => x.remove("columns"),
          },
        ],
      },
    ];
  run(menu: TableMenu, { run, again }: Action) {
    if (!again) this.toggle.emit(menu);
    this.act.emit(run);
  }
  style(look: Parameters<TableSession["style"]>[0]) {
    this.act.emit((session) => session.style(look));
  }
}
