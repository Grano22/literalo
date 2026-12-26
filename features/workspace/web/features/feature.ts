import { DatePipe } from "@angular/common";
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
  output,
  signal,
  viewChild,
} from "@angular/core";
import {
  availability,
  choices,
  commitPattern,
  type Item,
} from "../../../../packages/shared";
import { examples } from "../editor";
import { Inline } from "../inline";
import { display, label, nameHints, spoken } from "../labels";
import { NoticeBar, RecordEdits } from "../record-edits";
import { Tags } from "../tags";
import { Workspace } from "../workspace";
import { progress } from "./card";
import { ago, months, rhythm, span, timeline } from "./history";

/** One page for a feature: its current state, tickets and history. */
@Component({
  selector: "lit-feature",
  imports: [DatePipe, Inline, NoticeBar, Tags],
  templateUrl: "./feature.html",
})
export class FeaturePage {
  store = inject(Workspace);
  locale = inject(LOCALE_ID);
  feature = input.required<Item>();
  back = output();
  openTicket = output<string>();
  newTicket = output();
  edits = new RecordEdits(this.store, () => this.feature());
  label = label;
  display = display;
  spoken = spoken;
  choices = choices;
  availability = availability;
  examples = examples;
  nameHint = nameHints.Feature;
  ago = ago;
  span = span;
  state = [
    "Version",
    "State",
    "Development status",
    "Since",
    "Release planned",
  ];
  /** What a recorded change can set, besides its commit and note. */
  patchable = ["Version", "State", "Development status", "Release planned"];
  checkCommit = (value: string) =>
    !value || commitPattern.test(value)
      ? ""
      : $localize`Enter a git commit hash of at least 7 characters.`;
  private top = viewChild.required<ElementRef<HTMLElement>>("top");
  constructor() {
    // The list entry that had the focus is gone.
    afterNextRender(() => {
      scrollTo(0, 0);
      this.top().nativeElement.focus({ preventScroll: true });
    });
  }
  available = computed(
    () => this.feature().data["Availability"]?.split(", ") ?? [],
  );
  toggle(option: string) {
    const on = this.available();
    const next = availability.filter((x) => on.includes(x) !== (x === option));
    return this.edits.set("Availability", next.join(", "));
  }

  points = computed(() => timeline(this.feature().history));
  rhythm = computed(() => rhythm(this.feature().history));
  bars = computed(() => {
    const counts = months(this.feature().history);
    const most = Math.max(1, ...counts.map(({ count }) => count));
    return counts.map(({ start, count }, i) => ({
      start,
      count,
      x: i * 22,
      height: count ? Math.max(6, (count / most) * 52) : 2,
    }));
  });
  /** Only known hosts, because the address comes from a record. */
  private repository = computed(() =>
    this.store
      .items()
      .find(({ id }) => id === this.feature().parent)
      ?.data["Locations"]?.split("\n")
      .map((line) => line.trim())
      .find((line) =>
        /^https:\/\/(github|gitlab)\.com\/[\w.-]+\/[\w./-]+$/.test(line),
      )
      ?.replace(/(\.git)?\/?$/, ""),
  );
  commitUrl(commit: string) {
    const repository = this.repository();
    return repository && commitPattern.test(commit)
      ? repository + "/commit/" + commit
      : null;
  }

  /** The feature as it was when the form opened, so typing is never replaced. */
  recording = signal<Item | null>(null);
  busy = signal(false);
  problem = signal("");
  open() {
    this.problem.set("");
    this.recording.set(this.feature());
  }
  async record(event: SubmitEvent) {
    event.preventDefault();
    const start = this.recording();
    if (!start || this.busy()) return;
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const next: Record<string, string> = {
      Availability: form.getAll("Availability").join(", "),
    };
    for (const field of this.patchable) next[field] = text(field);
    const data = Object.fromEntries(
      Object.entries(next).filter(
        ([field, value]) => value !== (start.data[field] ?? ""),
      ),
    );
    const commit = text("Last change");
    if (commit) data["Last change"] = commit;
    const note = text("note");
    if (!note && !Object.keys(data).length)
      return this.problem.set(
        $localize`Change a value, or add a commit or a note.`,
      );
    this.busy.set(true);
    const problem = await this.store.patch(start.id, { data, note });
    this.busy.set(false);
    this.problem.set(problem);
    if (problem) return;
    this.recording.set(null);
    this.edits.notice.set({ text: $localize`Change recorded` });
  }

  work = computed(() => progress(this.store.items(), this.feature().id));
  others = computed(() =>
    this.store
      .items()
      .filter(
        ({ kind, parent, data }) =>
          kind === "Ticket" &&
          parent === this.feature().parent &&
          data["Feature"] !== this.feature().id,
      ),
  );
  title(id?: string) {
    return this.store.items().find((item) => item.id === id)?.title;
  }
  connect(ticket: string, feature = "") {
    const find = () => this.store.items().find(({ id }) => id === ticket);
    const first = find();
    if (first) void this.edits.set("Feature", feature, () => find() ?? first);
  }
}
