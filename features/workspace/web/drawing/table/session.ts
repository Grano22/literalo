import {
  areaAt,
  bodyOf,
  cellOf,
  spansOf,
  mostLetters,
  textsOf,
  type Row,
  type StyledCell,
  type TableData,
} from "../../../../../packages/shared/table";
import { readable } from "../colors";
import type { Editor } from "../editor";
import type { Held } from "../mind/session";
import { holds, type Box, type Point } from "../path";
import type { Press } from "../tools";
import { lineHeight } from "../text";
import {
  addColumns,
  addRows,
  between,
  dropColumns,
  dropRows,
  emptyRow,
  fillIn,
  landed,
  merge,
  mergeProblem,
  type MergeProblem,
  placeFor,
  split,
  tidy,
  wholeArea,
  moveColumns,
  moveRows,
  setCells,
  setColumns,
  setRows,
  sortRows,
} from "./change";
import { readTable, toTabs } from "./files";
import { gripsOf, type Grip, type Grips } from "./grips";
import {
  boxOf,
  fitting,
  indexAt,
  layoutOf,
  lookAt,
  roomOf,
  settled,
  textKeys,
  textLookOf,
  type Area,
  type Place,
  type Table,
  type TextLook,
} from "./layout";
import { fold } from "./overflow";
import { wordsAt } from "./look";

export type Kind = "cells" | "rows" | "columns";
type Range = { kind: Kind; from: Place; to: Place };
/** The look of cells, rows or columns, whatever is chosen. */
export type CellLook = Partial<Omit<StyledCell, "text" | "across" | "down">>;

/**
 * What is chosen inside of a table, and everything that changes it. It knows
 * no framework. Every change is one step that can be undone.
 */
export class TableSession {
  range?: Range;
  /** The cell whose words are being written. */
  writing?: Place;
  /** The words began with a letter that was typed on the cell. */
  begun = false;
  /** What the pointer is on, or what it moves. */
  over?: Grip;
  /** Where moved rows or columns would go. */
  drop?: { rows: boolean; at: number };
  /** Tells people why some cells cannot be merged. */
  refused = (_: MergeProblem) => {};
  private last?: number;
  /** Whether the last two presses were on the bars around the table. */
  private pressed = [false, false];

  constructor(private editor: Editor) {}

  /** The table that is selected by itself. */
  get piece(): Table | undefined {
    const { selection, scene } = this.editor;
    if (selection.size !== 1) return;
    const piece = scene.get([...selection][0]);
    return piece?.type === "table" ? piece : undefined;
  }
  /** Cells are meant, and not the table itself. */
  get within() {
    return !!this.range;
  }
  get area(): Area | undefined {
    const { range, piece } = this;
    if (!range || !piece) return;
    const { kind, from, to } = range;
    const last = {
      row: piece.rows.length - 1,
      column: piece.columns.length - 1,
    };
    const span = (a: number, b: number, whole: boolean, last: number) =>
      whole
        ? [0, last]
        : [Math.min(a, b, last), Math.min(Math.max(a, b), last)];
    const [top, bottom] = span(from.row, to.row, kind === "columns", last.row);
    const [left, right] = span(
      from.column,
      to.column,
      kind === "rows",
      last.column,
    );
    const area = { top, bottom, left, right };
    return kind === "cells" ? wholeArea(piece, area) : area;
  }
  /** The first chosen cell with what it says. */
  get cell() {
    const { area, piece } = this;
    if (!area || !piece) return;
    const { top, left } = areaAt(piece, area.top, area.left);
    return cellOf(piece.rows[top], left);
  }
  /** Forgets what is gone, such as after another piece was selected. */
  follow() {
    const { piece } = this;
    if (piece?.id === this.last) return;
    this.last = piece?.id;
    this.range = this.over = this.drop = undefined;
  }
  pick(range?: Range, show = false) {
    this.range = range;
    if (show) this.show();
    this.editor.refresh();
  }
  pickCell(place: Place, more = false) {
    const { range } = this;
    const from = more && range?.kind === "cells" ? range.from : place;
    this.pick({ kind: "cells", from, to: place }, true);
  }
  pickLine(kind: "rows" | "columns", at: number, more = false) {
    const place = { row: at, column: at };
    const from = more && this.range?.kind === kind ? this.range.from : place;
    this.pick({ kind, from, to: place });
  }
  all() {
    const { piece } = this;
    if (!piece) return;
    const to = { row: piece.rows.length - 1, column: piece.columns.length - 1 };
    this.pick({ kind: "cells", from: { row: 0, column: 0 }, to });
  }
  /** Moves the view when the last chosen cell is outside of it. */
  private show() {
    const { piece, range, editor } = this;
    if (!piece || !range) return;
    const { row, column } = range.to;
    const area = { top: row, bottom: row, left: column, right: column };
    const box = this.toWorld(piece, boxOf(layoutOf(piece), area));
    const { view } = editor;
    if (!holds(view.free, box))
      view.show({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  private toWorld = ({ x, y }: Table, box: Box): Box => ({
    ...box,
    x: x + box.x,
    y: y + box.y,
  });
  private placeAt(piece: Table, { x, y }: Point): Place {
    const { xs, ys } = layoutOf(piece);
    const [row, column] = [indexAt(ys, y - piece.y), indexAt(xs, x - piece.x)];
    return this.firstOf(piece, { row, column });
  }
  /** Where the cell begins that covers a place. */
  private firstOf(piece: Table, { row, column }: Place): Place {
    const { top, left } = areaAt(piece, row, column);
    return { row: top, column: left };
  }
  change(run: (table: Table) => Table, range = this.range) {
    const { piece, editor } = this;
    if (!piece || piece.locked) return;
    const next = tidy(run(piece));
    if (next !== piece) editor.scene.commit([settled(next)]);
    this.over = undefined;
    this.range = range;
    // There may be fewer rows or columns now.
    const { area } = this;
    if (area && range && range.kind !== "cells") {
      const from = { row: area.top, column: area.left };
      this.range = {
        ...range,
        from,
        to: { row: area.bottom, column: area.right },
      };
    }
    editor.refresh();
  }

  // Rows and columns
  private lines(kind: "rows" | "columns", from: number, to = from): Range {
    return {
      kind,
      from: { row: from, column: from },
      to: { row: to, column: to },
    };
  }
  /** Adds rows at a place, or as many as are chosen beside them. */
  addRow(at: number, count = 1, row: Row = emptyRow()) {
    const { piece } = this;
    if (!piece) return;
    const place = between(at, bodyOf(piece));
    const rows = Array.from({ length: count }, () => row);
    this.change(
      (x) => addRows(x, at, rows),
      this.lines("rows", place, place + count - 1),
    );
  }
  addColumn(at: number, count = 1) {
    this.change(
      (x) => addColumns(x, at, count),
      this.lines("columns", at, at + count - 1),
    );
  }
  /** Beside what is chosen, or at the end. */
  insert(what: "above" | "below" | "left" | "right" | "title") {
    const { area, piece } = this;
    if (!piece) return;
    const rows = area ? area.bottom - area.top + 1 : 1;
    const columns = area ? area.right - area.left + 1 : 1;
    // A chosen column has all rows, but nobody wants as many new ones.
    const { kind } = this.range ?? {};
    const many = kind === "columns" ? 1 : rows;
    const wide = kind === "rows" ? 1 : columns;
    const { from, to } = bodyOf(piece);
    const below = area && kind !== "columns" ? area.bottom + 1 : to;
    const above = area && kind !== "columns" ? area.top : from;
    if (what === "above") this.addRow(above, many);
    else if (what === "below") this.addRow(below, many);
    else if (what === "title") {
      this.addRow(above, 1, { cells: [], sub: true });
      this.write({ row: between(above, bodyOf(piece)), column: 0 });
    } else if (what === "left") this.addColumn(area?.left ?? 0, wide);
    else this.addColumn((area?.right ?? piece.columns.length - 1) + 1, wide);
  }
  remove(kind = this.range?.kind) {
    const { area, piece } = this;
    if (!area || !piece) return;
    if (kind === "cells") return this.style({}, true);
    const { top, bottom, left, right } = area;
    const rows = kind === "rows";
    const next = rows
      ? dropRows(piece, top, bottom)
      : dropColumns(piece, left, right);
    // Without any row or column there is no table.
    if (next === piece) return this.editor.remove();
    const at = rows
      ? Math.min(top, next.rows.length - 1)
      : Math.min(left, next.columns.length - 1);
    const same = this.range?.kind === kind;
    this.change(
      () => next,
      same ? this.lines(rows ? "rows" : "columns", at) : this.range,
    );
  }
  /** Copies chosen rows or columns, with rows for single cells. */
  duplicate() {
    const { area, piece, range } = this;
    if (!area || !piece) return;
    const { top, bottom, left, right } = area;
    if (range!.kind !== "columns") {
      const rows = piece.rows.slice(top, bottom + 1);
      const at = between(bottom + 1, bodyOf(piece));
      return this.change(
        (x) => addRows(x, at, rows),
        this.lines("rows", at, at + rows.length - 1),
      );
    }
    const count = right - left + 1;
    this.change(
      (x) => {
        const wide = addColumns(x, right + 1, count);
        if (wide === x) return x;
        const all = { top: 0, bottom: x.rows.length - 1 };
        const to = { ...all, left: right + 1, right: right + count };
        const columns = wide.columns.map((column, i) =>
          i > right && i <= right + count
            ? { ...x.columns[i - count] }
            : column,
        );
        return setCells({ ...wide, columns }, to, (cell, row, column) =>
          cellOf(x.rows[row], column - count),
        );
      },
      this.lines("columns", right + 1, right + count),
    );
  }
  /** Moves what is chosen by one row or column. */
  shift(kind: "rows" | "columns", by: 1 | -1) {
    const { area, piece } = this;
    if (!area || !piece) return;
    const [from, to] =
      kind === "rows" ? [area.top, area.bottom] : [area.left, area.right];
    const at = by < 0 ? from - 1 : to + 2;
    if (at < 0 || at > piece[kind].length) return;
    this.carry(kind, from, to, placeFor(piece, kind, from, to, at, by));
  }
  private carry(
    kind: "rows" | "columns",
    from: number,
    to: number,
    at: number,
  ) {
    const { piece, range } = this;
    if (!piece) return;
    const move = kind === "rows" ? moveRows : moveColumns;
    const next = move(piece, from, to, at);
    if (next === piece) return;
    // The choice goes along, also when only cells of the lines are chosen.
    const by = landed(piece, kind, from, to, at) - from;
    const moved = ({ row, column }: Place) =>
      kind === "rows"
        ? { row: row + by, column }
        : { row, column: column + by };
    this.change(
      () => next,
      range && { ...range, from: moved(range.from), to: moved(range.to) },
    );
  }
  sort(down: boolean, locale?: string) {
    const { area } = this;
    if (area) this.change((x) => sortRows(x, area.left, down, locale));
  }
  /** A strong line after the chosen rows or columns, or none any more. */
  rule(kind: "rows" | "columns") {
    const { area, piece } = this;
    if (!area || !piece) return;
    const at = kind === "rows" ? area.bottom : area.right;
    const rule = piece[kind][at].rule ? undefined : (true as const);
    this.change((x) =>
      kind === "rows"
        ? setRows(x, at, at, { rule })
        : setColumns(x, at, at, { rule }),
    );
  }
  /** Turns the chosen rows into titles across the table, or back. */
  title() {
    const { area, piece } = this;
    if (!area || !piece) return;
    const { top, bottom } = area;
    const sub = piece.rows[top].sub ? undefined : (true as const);
    this.change((x) => setRows(x, top, bottom, { sub }));
  }
  /** Whether a merged cell is chosen, which can be split again. */
  get merged() {
    const { area, piece } = this;
    return (
      !!area &&
      !!piece &&
      spansOf(piece).list.some(
        (x) =>
          x.row <= area.bottom &&
          x.row + x.down > area.top &&
          x.column <= area.right &&
          x.column + x.across > area.left,
      )
    );
  }
  /** Whether the chosen cells are only one already. */
  get single() {
    const { area, piece } = this;
    if (!area || !piece) return true;
    const { bottom, right } = areaAt(piece, area.top, area.left);
    return bottom >= area.bottom && right >= area.right;
  }
  /** Makes one cell of the chosen ones, or says why that is not possible. */
  merge() {
    const { piece } = this;
    if (!piece || !this.area || this.single) return;
    const area = wholeArea(piece, this.area);
    const problem = mergeProblem(piece, area);
    if (problem) return this.refused(problem);
    const from = { row: area.top, column: area.left };
    this.change((x) => merge(x, area), { kind: "cells", from, to: from });
  }
  split() {
    const { area } = this;
    if (area) this.change((x) => split(x, area));
  }
  fit(column?: number) {
    const { area, piece } = this;
    if (!piece) return;
    const from = column ?? area?.left ?? 0;
    const to = column ?? area?.right ?? piece.columns.length - 1;
    this.change((x) => ({
      ...x,
      columns: x.columns.map((it, i) =>
        i < from || i > to ? it : { ...it, width: fitting(x, i) },
      ),
    }));
  }
  /** Shares the room of the chosen columns, or of all when one is chosen. */
  even() {
    const { area } = this;
    this.change((x) => {
      const one = !area || area.left === area.right;
      const [from, to] = one
        ? [0, x.columns.length - 1]
        : [area.left, area.right];
      const chosen = x.columns.slice(from, to + 1);
      const width =
        chosen.reduce((sum, it) => sum + it.width, 0) / chosen.length;
      return setColumns(x, from, to, { width });
    });
  }

  // The look
  set(values: Partial<TableData>) {
    this.change((table) => {
      const next: Record<string, unknown> = { ...table };
      for (const [key, value] of Object.entries(values))
        if (value === undefined) delete next[key];
        else next[key] = value;
      return next as Table;
    });
  }
  /** The fill that is set for what is chosen. */
  get fill() {
    const { area, piece, range, cell } = this;
    if (!area || !piece) return;
    if (range!.kind === "columns") return piece.columns[area.left].fill;
    const line = range!.kind === "rows" ? piece.rows[area.top].fill : undefined;
    return cell?.fill ?? line;
  }
  /** The text settings of what is chosen itself, and how that looks at last. */
  get text(): { own: TextLook; shown: TextLook } {
    const { area, piece, range } = this;
    if (!area || !piece) return { own: {}, shown: {} };
    const whole = range!.kind === "columns";
    // The header of a column looks different from most of it.
    const row = whole
      ? Math.min(bodyOf(piece).from, piece.rows.length - 1)
      : area.top;
    const at = this.firstOf(piece, { row, column: area.left });
    const own = whole
      ? piece.columns[area.left]
      : cellOf(piece.rows[at.row], at.column);
    return { own: textLookOf(own), shown: lookAt(piece, at.row, at.column) };
  }
  /** Sets how the text of the whole table looks. */
  setText(all: TextLook) {
    const { color, ...look } = all;
    const has = "color" in all;
    const values: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(look))
      values[key] = value === false ? undefined : value;
    if ("size" in look && !look.size) delete values["size"];
    if (has) values["letterColor"] = color;
    this.set(values);
  }
  /** Makes chosen text look like the rest of the table again. */
  resetText() {
    this.style(Object.fromEntries(textKeys.map((key) => [key, undefined])));
  }
  toggle(key: "bold" | "italic" | "underline") {
    this.style({ [key]: !this.text.shown[key] });
  }
  /** Changes the look of the chosen cells, or empties them. */
  style(look: CellLook, empty = false) {
    const { area, range } = this;
    if (!area || !range) return;
    const { top, bottom, left, right } = area;
    const { kind } = range;
    this.change((table) => {
      let next = table;
      const cells: CellLook = { ...look };
      // Whole lines keep their look for cells that are added later.
      if (kind === "rows" && "fill" in look) {
        next = setRows(next, top, bottom, { fill: look.fill });
        cells.fill = undefined;
      }
      if (kind === "columns" && !empty) {
        next = setColumns(next, left, right, look);
        for (const key in cells) cells[key as keyof CellLook] = undefined;
      }
      return setCells(next, area, (cell) => ({
        ...cell,
        ...cells,
        ...(empty && { text: "" }),
      }));
    });
  }

  // Clipboard
  copy() {
    const { area, piece } = this;
    if (!area || !piece) return;
    const { top, bottom, left, right } = area;
    const rows = piece.rows
      .slice(top, bottom + 1)
      .map((row) => textsOf(row, piece.columns.length).slice(left, right + 1));
    return toTabs(rows);
  }
  /** Writes copied cells from the first chosen one on. */
  paste(text: string) {
    const { area, piece } = this;
    if (!area || !piece) return false;
    const clean = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
    const rows = readTable(clean, clean.includes("\t") ? "\t" : undefined)
      ?.rows ?? [[clean]];
    const { top, left, bottom, right } = area;
    const [first] = rows;
    // One text fills everything that is chosen.
    if (rows.length === 1 && first.length === 1) {
      this.change((x) =>
        setCells(x, area, (cell) => ({ ...cell, text: first[0] })),
      );
      return true;
    }
    const wide = Math.max(...rows.map((x) => x.length));
    this.change((x) => fillIn(x, top, left, rows), {
      kind: "cells",
      from: { row: top, column: left },
      to: {
        row: Math.max(
          top + rows.length - 1,
          this.range!.kind === "cells" ? 0 : bottom,
        ),
        column: Math.max(
          left + wide - 1,
          this.range!.kind === "rows" ? right : 0,
        ),
      },
    });
    return true;
  }

  // Pointer
  private grips(piece: Table) {
    const { scene, view } = this.editor;
    const marks = scene.marks(piece.id);
    const below = Math.max(
      0,
      ...marks.map((x) => x.y + x.height - piece.height),
    );
    return gripsOf(piece, view, below);
  }
  private gripAt(piece: Table, point: Point) {
    if (this.editor.tool !== "select" || piece.locked) return;
    return this.grips(piece)?.at(this.editor.view.toScreen(point));
  }
  leave(): undefined {
    if (!this.over) return;
    this.over = undefined;
    this.editor.refresh();
  }
  hover(point: Point) {
    const { piece, over } = this;
    const grip = piece && this.gripAt(piece, point);
    if (JSON.stringify(grip) !== JSON.stringify(over)) {
      this.over = grip;
      this.editor.refresh();
    }
    if (!grip) return;
    const { type } = grip;
    return type === "width"
      ? "col-resize"
      : type === "height"
        ? "row-resize"
        : type === "row" || type === "column" || type === "corner"
          ? "grab"
          : "pointer";
  }
  /** Nothing is returned when the table is meant as a piece like others. */
  down(press: Press): Held | undefined {
    const { piece } = this;
    const grip = piece && this.gripAt(piece, press.point);
    const bar = !!grip && grip.type !== "width" && grip.type !== "height";
    this.pressed = [this.pressed[1], bar];
    if (!piece) return;
    if (grip) return this.take(piece, grip, press);
    const { x, y, width, height } = piece;
    const { point } = press;
    const inside =
      point.x > x && point.y > y && point.x < x + width && point.y < y + height;
    // The first press on cells moves the table, and a click chooses one.
    if (!inside || this.editor.scene.at(point) !== piece) return;
    const place = this.placeAt(piece, point);
    if (!this.within && !press.shift) return;
    this.pickCell(place, press.shift);
    return {
      drag: ({ point }) => this.pickCell(this.placeAt(piece, point), true),
    };
  }
  /** Two quick clicks on the bars are only clicks, and never begin a text. */
  get barPressed() {
    return this.pressed.some(Boolean);
  }
  /** Chooses the cell under a click on a table that was selected before. */
  clicked(point: Point) {
    const { piece } = this;
    if (piece && !piece.locked) this.pickCell(this.placeAt(piece, point));
  }
  private take(piece: Table, grip: Grip, press: Press): Held | undefined {
    const { editor } = this;
    const { index } = grip;
    if (grip.type === "corner") {
      this.pick();
      return { move: true };
    }
    if (grip.type === "add-row")
      return { click: () => this.addRow(piece.rows.length) };
    if (grip.type === "add-column")
      return { click: () => this.addColumn(piece.columns.length) };
    if (grip.type === "insert-row") return { click: () => this.addRow(index) };
    if (grip.type === "insert-column")
      return { click: () => this.addColumn(index) };
    if (grip.type === "width") {
      const { width } = piece.columns[index];
      const least = piece.size + roomOf(piece).x * 2;
      return {
        drag: ({ point }) => {
          const next = Math.max(least, width + point.x - press.point.x);
          const columns = piece.columns.map((x, i) =>
            i === index ? { ...x, width: Math.round(next) } : x,
          );
          editor.scene.live([settled({ ...piece, columns })]);
        },
      };
    }
    if (grip.type === "height") {
      const { ys } = layoutOf(piece);
      const high = ys[index + 1] - ys[index];
      return {
        drag: ({ point }) => {
          const height = Math.max(
            1,
            Math.round(high + point.y - press.point.y),
          );
          editor.scene.live([
            settled(setRows(piece, index, index, { height })),
          ]);
        },
      };
    }
    const kind = grip.type === "row" ? "rows" : "columns";
    const { area, range } = this;
    const chosen =
      range?.kind === kind &&
      area &&
      (kind === "rows"
        ? index >= area.top && index <= area.bottom
        : index >= area.left && index <= area.right);
    if (press.shift || !chosen) this.pickLine(kind, index, press.shift);
    const many = chosen && !press.shift;
    const now = this.area!;
    const [from, to] =
      kind === "rows" ? [now.top, now.bottom] : [now.left, now.right];
    return {
      click: many ? () => this.pickLine(kind, index) : undefined,
      drag: ({ point }) => {
        const { xs, ys } = layoutOf(piece);
        const [starts, at] =
          kind === "rows" ? [ys, point.y - piece.y] : [xs, point.x - piece.x];
        const near = indexAt(starts, at);
        const half = (starts[near] + starts[near + 1]) / 2;
        const place = at > half ? near + 1 : near;
        this.drop = {
          rows: kind === "rows",
          at: placeFor(piece, kind, from, to, place),
        };
        editor.refresh();
      },
      up: () => {
        const { drop } = this;
        this.drop = undefined;
        if (drop) this.carry(kind, from, to, drop.at);
      },
      stop: () => (this.drop = undefined),
    };
  }

  // Text
  /** Writes in the cell under a point. On a border the column gets its width. */
  open(piece: Table, point?: Point) {
    const { editor } = this;
    const grip = point && this.gripAt(piece, point);
    editor.select([piece.id]);
    if (grip?.type === "width") return this.fit(grip.index);
    const { area } = this;
    const place = point
      ? this.placeAt(piece, point)
      : { row: area?.top ?? 0, column: area?.left ?? 0 };
    this.write(place);
  }
  /** Opens a field for the words. A letter that was typed replaces them. */
  write(place = this.range?.from, letter?: string) {
    const { piece, editor } = this;
    if (!piece || piece.locked || !place) return;
    const { row } = (place = this.firstOf(piece, place));
    const { column } = place;
    this.pickCell({ row, column });
    this.writing = { row, column };
    this.begun = letter !== undefined;
    editor.writing = editor.renderer.editing = piece.id;
    if (letter !== undefined) this.type(letter);
    editor.scene.repaint(piece.id);
    editor.refresh();
  }
  type(text: string) {
    const { piece, writing, editor } = this;
    if (!piece || !writing) return;
    const { row, column } = writing;
    const area = { top: row, bottom: row, left: column, right: column };
    const words = text.slice(0, mostLetters);
    const next = setCells(piece, area, (cell) => ({ ...cell, text: words }));
    if (next !== piece) editor.scene.live([settled(next)]);
  }
  wrote() {
    this.writing = undefined;
  }
  /** Where the field with the words has to be. */
  field() {
    const { piece, writing } = this;
    if (!piece || !writing) return;
    const { row, column } = writing;
    const layout = layoutOf(piece);
    const words = wordsAt(piece, layout, row, column);
    const { text } = cellOf(piece.rows[row], column);
    const area = areaAt(piece, row, column);
    const box = this.toWorld(piece, boxOf(layout, area));
    const room = roomOf(piece);
    const width = box.width - room.x * 2;
    const { size, long } = lookAt(piece, row, column);
    const { face } = words;
    // All of the text can be seen while it is written, over what is below.
    const way = long === "break" ? long : "wrap";
    const all = fold(text, width, size, face, way).lines.length;
    const paper =
      long !== way && (all > words.text.length || size > words.size);
    const high = Math.max(1, all) * size * lineHeight;
    const middle = piece.y + words.middle - high / 2;
    return {
      x: box.x + room.x,
      y: paper ? box.y + room.y : middle,
      width,
      height: high,
      part: `${row}-${column}`,
      text,
      align: words.align,
      color: paper ? readable("#ffffff") : words.color,
      size,
      face,
      paper,
      breaks: way === "break",
    };
  }

  // Keys
  /** Goes to a cell beside the last one. Titles count as one cell. */
  go(rows: number, columns: number, more = false) {
    const { piece, range, area } = this;
    if (!piece || !range || !area) return;
    // Whole rows and columns are left at the side where the arrow points to.
    const start = more
      ? range.to
      : range.kind === "cells"
        ? range.to
        : { row: area.top, column: area.left };
    // From the edge of a merged cell on.
    const cell = areaAt(piece, start.row, start.column);
    const low = Math.min(piece.rows.length - 1, cell.bottom + rows);
    const row = rows > 0 ? low : Math.max(0, start.row + rows);
    const last = piece.columns.length - 1;
    const column =
      columns > 0
        ? Math.min(last, cell.right + columns)
        : Math.max(0, start.column + columns);
    if (more && range.kind !== "cells")
      return this.pick({ ...range, to: { row, column } }, true);
    this.pickCell(this.firstOf(piece, { row, column }), more);
  }
  /** Tab goes from cell to cell, and at the end it adds a row. */
  tab(back = false) {
    const { piece, range } = this;
    if (!piece || !range) return;
    const { row, column } = this.firstOf(piece, range.to);
    const last = piece.columns.length - 1;
    /** The next cell that begins in a row. */
    const beside = (row: number, from: number) => {
      for (let x = from; x >= 0 && x <= last;) {
        const { top, left, right } = areaAt(piece, row, x);
        if (top === row) return { row, column: left };
        x = back ? left - 1 : right + 1;
      }
      return;
    };
    const { right } = areaAt(piece, row, column);
    const next = beside(row, back ? column - 1 : right + 1);
    if (next) return this.pickCell(next);
    if (back) {
      for (let y = row - 1; y >= 0; y--) {
        const cell = beside(y, last);
        if (cell) return this.pickCell(cell);
      }
      return;
    }
    if (row + 1 === piece.rows.length) {
      this.addRow(row + 1);
      // Above a total, so the new row is where writing goes on.
      const at = between(row + 1, bodyOf(this.piece!));
      const to = Math.min(at, bodyOf(this.piece!).to - 1);
      return this.pickCell({ row: to, column: 0 });
    }
    for (let y = row + 1; y < piece.rows.length; y++) {
      const cell = beside(y, 0);
      if (cell) return this.pickCell(cell);
    }
  }
  /** What a key does while something inside the table is chosen. */
  key(event: KeyboardEvent): (() => void) | undefined {
    const { shiftKey: shift, altKey: alt } = event;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const { piece, range } = this;
    if (!piece || piece.locked) return;
    if (!range)
      return mod || alt || shift || key !== "enter"
        ? undefined
        : () => this.pickCell({ row: 0, column: 0 });
    const lines = range.kind === "columns" ? "columns" : "rows";
    const { cell } = this;
    if (mod)
      return {
        enter: () => this.insert(shift ? "above" : "below"),
        d: () => this.duplicate(),
        a: () => this.all(),
        b: () => this.toggle("bold"),
        i: () => this.toggle("italic"),
        u: () => this.toggle("underline"),
        backspace: () => this.remove(lines),
        delete: () => this.remove(lines),
        // Nothing else of the board may change while cells are chosen.
        g: () => {},
      }[key];
    // On a Mac this key writes µ together with the option key.
    if (alt && (key === "m" || event.code === "KeyM"))
      return () => (this.single ? this.split() : this.merge());
    if (alt)
      return {
        arrowup: () => this.shift("rows", -1),
        arrowdown: () => this.shift("rows", 1),
        arrowleft: () => this.shift("columns", -1),
        arrowright: () => this.shift("columns", 1),
      }[key];
    const page = 10;
    const run = {
      tab: () => this.tab(shift),
      enter: () => this.write(),
      f2: () => this.write(),
      delete: () => this.remove(),
      backspace: () => this.remove(),
      arrowleft: () => this.go(0, -1, shift),
      arrowright: () => this.go(0, 1, shift),
      arrowup: () => this.go(-1, 0, shift),
      arrowdown: () => this.go(1, 0, shift),
      home: () => this.go(0, -Infinity, shift),
      end: () => this.go(0, Infinity, shift),
      pagedown: () => this.go(page, 0, shift),
      pageup: () => this.go(-page, 0, shift),
    }[key] as (() => void) | undefined;
    if (run) return run;
    // Any letter replaces the words, as in a spreadsheet.
    if (event.key.length === 1 && event.key !== " ") {
      const { top: row, left: column } = this.area!;
      const place = range.kind === "cells" ? range.to : { row, column };
      return () => this.write(place, event.key);
    }
    return;
  }

  /** What is painted above the table. */
  overlay(): { grips?: Grips; chosen: Box[]; line?: [Point, Point] } {
    const { piece, area, editor, drop } = this;
    if (!piece || editor.tool !== "select") return { chosen: [] };
    const layout = layoutOf(piece);
    const { xs, ys } = layout;
    const chosen = area ? [this.toWorld(piece, boxOf(layout, area))] : [];
    const { x, y, width, height } = piece;
    const line: [Point, Point] | undefined =
      drop &&
      (drop.rows
        ? [
            { x, y: y + ys[drop.at] },
            { x: x + width, y: y + ys[drop.at] },
          ]
        : [
            { x: x + xs[drop.at], y },
            { x: x + xs[drop.at], y: y + height },
          ]);
    const grips = piece.locked || this.writing ? undefined : this.grips(piece);
    if (grips)
      Object.assign(grips, { over: this.over, area, kind: this.range?.kind });
    return { grips, chosen, line };
  }
}
