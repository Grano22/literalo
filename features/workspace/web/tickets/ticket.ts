import { Component, computed, inject, input, output } from "@angular/core";
import {
  choices,
  closed,
  people,
  stages,
  type Item,
} from "../../../../packages/shared";
import { Comments } from "../comments";
import { Copy } from "../copy";
import { examples, optionIcon } from "../editor";
import { Inline } from "../inline";
import { label, nameHints } from "../labels";
import { NoticeBar, RecordEdits } from "../record-edits";
import { Tags } from "../tags";
import { Workspace } from "../workspace";

/** One page for a ticket: its stage, texts, details and comments. */
@Component({
  selector: "lit-ticket",
  imports: [Comments, Copy, Inline, NoticeBar, Tags],
  templateUrl: "./ticket.html",
})
export class TicketPage {
  store = inject(Workspace);
  ticket = input.required<Item>();
  openFeature = output<string>();
  openDiscussion = output<string>();
  edits = new RecordEdits(this.store, () => this.ticket());
  label = label;
  people = people;
  private order = (from = "", to = "") =>
    from && to && to < from ? $localize`The end is before the start.` : "";
  fromCheck = (day: string) => this.order(day, this.ticket().data["To"]);
  toCheck = (day: string) => this.order(this.ticket().data["From"], day);
  choices = choices;
  examples = examples;
  optionIcon = optionIcon;
  nameHint = nameHints.Ticket;
  brief = ["Comprehensive description", "Acceptance criteria", "Plan"];
  limits = ["Usage", "Platform/Compatibility", "Tradeoffs"];
  stages = stages;
  closed = closed;
  /** What it means that the ticket is closed like this. */
  meaning: Record<string, string> = {
    Archived: $localize`No longer of interest, but kept for later.`,
    Abandoned: $localize`Work began and was given up.`,
    Canceled: $localize`It was decided not to do this.`,
  };
  /** The position in the stages, or -1 when the ticket is closed. */
  stage = computed(() =>
    this.stages.findIndex((x) => x === this.ticket().data["Status"]),
  );
  next = computed(() => this.stages[this.stage() + 1]);
  private find(id?: string) {
    return this.store.items().find((item) => item.id === id);
  }
  feature = computed(() => this.find(this.ticket().data["Feature"]));
  discussion = computed(() => this.find(this.ticket().source));
  features = computed(() =>
    this.store
      .items()
      .filter(
        ({ kind, parent }) =>
          kind === "Feature" && parent === this.ticket().parent,
      ),
  );
}
