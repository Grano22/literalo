import { Component, output, signal } from "@angular/core";
import type {
  Cell,
  Row,
  TableData,
} from "../../../../../packages/shared/table";
import { readTable, type Read } from "./files";

export type NewTable = TableData & { size: number };
const width = 150;
const title = (text: string): Row => ({ cells: [text], section: true });
const rowsOf = (...rows: Cell[][]): Row[] => rows.map((cells) => ({ cells }));
const base = { size: 16, head: true, round: true } as const;
/** An empty table, or one with cells that were read somewhere else. */
export const tableOf = (columns: number, rows: Row[], more = {}): NewTable => ({
  ...base,
  columns: Array.from({ length: columns }, () => ({ width })),
  rows,
  ...more,
});
export function tableFrom({ rows, head }: Read): NewTable {
  const columns = Math.max(...rows.map((x) => x.length));
  const size = 16;
  // As wide as the longest text of a column, but not too wide to look at.
  const widths = Array.from({ length: columns }, (_, i) => {
    const longest = Math.max(...rows.map((x) => (x[i] ?? "").length));
    return Math.min(320, Math.max(70, longest * size * 0.56 + size * 2));
  });
  return {
    ...tableOf(columns, rowsOf(...rows)),
    columns: widths.map((width) => ({ width: Math.round(width) })),
    head: head || rows.length > 1 || undefined,
  } as NewTable;
}
type Template = { id: string; name: string; make: () => NewTable };
const wide = (table: NewTable, ...widths: number[]) => ({
  ...table,
  columns: table.columns.map((x, i) => ({ ...x, width: widths[i] ?? x.width })),
});
const templates: Template[] = [
  {
    id: "compare",
    name: $localize`Comparison`,
    make: () => {
      const names = [1, 2, 3].map((n) => $localize`Option ${n}:number:`);
      const table = tableOf(
        4,
        rowsOf(
          ["", ...names],
          [$localize`Price`],
          [$localize`Effort`],
          [$localize`Risk`],
          [$localize`Fits our goals`],
        ),
        { side: true, banded: "odd" },
      );
      table.columns = table.columns.map((x, i) =>
        i ? { ...x, align: "center" } : x,
      );
      return table;
    },
  },
  {
    id: "plan",
    name: $localize`Plan`,
    make: () =>
      wide(
        tableOf(4, [
          ...rowsOf([
            $localize`Task`,
            $localize`Who`,
            $localize`Until`,
            $localize`Status`,
          ]),
          title($localize`Now`),
          ...rowsOf([], []),
          title($localize`Next`),
          ...rowsOf([], []),
        ]),
        240,
      ),
  },
  {
    id: "decision",
    name: $localize`Decision`,
    make: () =>
      wide(
        tableOf(
          4,
          rowsOf(
            [
              $localize`Option`,
              $localize`For`,
              $localize`Against`,
              $localize`Decided`,
            ],
            [],
            [],
            [],
          ),
          { headLook: "light", lines: "rows" },
        ),
        160,
        220,
        220,
        120,
      ),
  },
  {
    id: "risks",
    name: $localize`Risks`,
    make: () =>
      wide(
        tableOf(
          4,
          rowsOf(
            [
              $localize`Risk`,
              $localize`How likely`,
              $localize`How bad`,
              $localize`What we do`,
            ],
            [],
            [],
            [],
          ),
          { tint: "#b3263f", banded: "even" },
        ),
        220,
        110,
        110,
        260,
      ),
  },
  {
    id: "budget",
    name: $localize`Budget`,
    make: () => {
      const table = tableOf(
        3,
        rowsOf(
          [$localize`Item`, $localize`Planned`, $localize`Spent`],
          [],
          [],
          [],
          [$localize`Total`],
        ),
        { foot: true, headLook: "plain", lines: "rows" },
      );
      table.columns = table.columns.map((x, i) =>
        i ? { ...x, align: "right", width: 120 } : { ...x, width: 220 },
      );
      return table;
    },
  },
];

/** Starts a table: with a size, from a template or from copied cells. */
@Component({
  selector: "lit-table-create",
  template: `
    <div class="size-grid" aria-hidden="true" (mouseleave)="over.set(null)">
      @for (row of [1, 2, 3, 4, 5, 6]; track row) {
        @for (column of [1, 2, 3, 4, 5, 6, 7, 8]; track column) {
          <button
            type="button"
            tabindex="-1"
            [class.on]="row <= shown().rows && column <= shown().columns"
            (mouseenter)="over.set({ rows: row, columns: column })"
            (click)="add(column, row)"
          ></button>
        }
      }
    </div>
    <form class="size-fields" (submit)="$event.preventDefault(); add()">
      <label>
        <ng-container i18n>Columns</ng-container>
        <input
          #wide
          class="form-input"
          type="number"
          min="1"
          max="50"
          required
          [value]="shown().columns"
          (input)="size.set({ rows: size().rows, columns: wide.valueAsNumber })"
        />
      </label>
      <label>
        <ng-container i18n>Rows</ng-container>
        <input
          #high
          class="form-input"
          type="number"
          min="1"
          max="1000"
          required
          [value]="shown().rows"
          (input)="
            size.set({ rows: high.valueAsNumber, columns: size().columns })
          "
        />
      </label>
      <button class="soft" i18n>Insert table</button>
    </form>
    <h2 i18n>Templates</h2>
    <div class="choices">
      @for (x of templates; track x.id) {
        <button type="button" (click)="table.emit(x.make())">
          {{ x.name }}
        </button>
      }
    </div>
    <details class="figure-group">
      <summary i18n>From copied cells</summary>
      <textarea
        #words
        class="form-textarea"
        rows="5"
        aria-label="Copied cells"
        i18n-aria-label
        aria-describedby="table-problem"
      ></textarea>
      <button type="button" class="soft" (click)="read(words.value)" i18n>
        Make a table
      </button>
      <p class="hint" i18n>
        Cells of a spreadsheet, CSV and Markdown become a table. You can also
        paste them on the board.
      </p>
      <p id="table-problem" class="board-problem" role="alert">
        {{ problem() }}
      </p>
    </details>
  `,
})
export class TableCreate {
  table = output<NewTable>();
  templates = templates;
  size = signal({ rows: 4, columns: 3 });
  over = signal<{ rows: number; columns: number } | null>(null);
  shown = () => this.over() ?? this.size();
  problem = signal("");
  add(columns = this.size().columns, rows = this.size().rows) {
    if (!(columns >= 1 && rows >= 1)) return;
    this.over.set(null);
    this.table.emit(
      tableOf(
        Math.min(50, Math.floor(columns)),
        Array.from({ length: Math.min(1000, Math.floor(rows)) }, () => ({
          cells: [],
        })),
      ),
    );
  }
  read(text: string) {
    const read = readTable(text);
    this.problem.set(read ? "" : $localize`No cells were found in this text.`);
    if (read) this.table.emit(tableFrom(read));
  }
}
