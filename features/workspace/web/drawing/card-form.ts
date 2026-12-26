import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from "@angular/core";
import {
  form,
  FormField,
  maxLength,
  readonly,
  validate,
} from "@angular/forms/signals";
import { statuses, type Item } from "../../../../packages/shared";
import { label, spoken } from "../labels";
import { Person } from "../person";
import { Icon } from "./parts";
import { splitTags, Tags } from "../tags";
import { Workspace } from "../workspace";
import { addressOf } from "./address";
import {
  cardColors,
  cardKinds,
  cardOf,
  cardWords,
  only,
  recordKind,
  signs,
  ticketFields,
  type Card,
  type CardColor,
  type CardKind,
} from "./cards";

const fresh = "new";
/** What a card says. The look of it is changed on the board. */
@Component({
  selector: "lit-card-form",
  imports: [FormField, Icon, Person, Tags],
  templateUrl: "./card-form.html",
})
export class CardForm implements OnInit {
  private store = inject(Workspace);
  /** The card with what its record says now. */
  card = input.required<Card>();
  project = input.required<string>();
  save = output<Partial<Card>>();
  closed = output();
  private dialog = viewChild.required<ElementRef<HTMLDialogElement>>("dialog");
  private first = viewChild.required<ElementRef<HTMLElement>>("first");

  label = label;
  spoken = spoken;
  signs = signs;
  kinds = cardKinds.map((id) => ({ id, name: cardWords[id] }));
  statuses = statuses;
  colors: Record<CardColor, string> = {
    gray: $localize`Gray`,
    red: $localize`Red`,
    orange: $localize`Orange`,
    yellow: $localize`Yellow`,
    green: $localize`Green`,
    blue: $localize`Blue`,
    purple: $localize`Purple`,
  };
  cardColors = cardColors;
  kind = signal<CardKind>("custom");
  /** The ID of the ticket or feature, or that a new one is wanted. */
  record = signal("");
  tags = signal<string | undefined>("");
  labels = signal<{ text: string; color: CardColor }[]>([]);
  color = signal<CardColor>("blue");
  private model = signal({
    text: "",
    body: "",
    status: "",
    from: "",
    to: "",
    assignee: "",
    owner: "",
    href: "",
  });
  fields = form(this.model, (path) => {
    maxLength(path.text, 2000);
    maxLength(path.body, 5000);
    maxLength(path.status, 100);
    readonly(path.text, () => !!this.connected());
    readonly(path.status, () => !!this.connected() && !this.isTicket());
    validate(path.to, ({ value, valueOf }) =>
      value() && value() < valueOf(path.from)
        ? { kind: "order", message: $localize`This is before the start.` }
        : null,
    );
    validate(path.href, ({ value }) =>
      value().trim() && !addressOf(value())
        ? {
            kind: "address",
            message: $localize`Enter a web address such as https://example.com.`,
          }
        : null,
    );
  });
  busy = signal(false);
  problem = signal("");

  type = computed(() => recordKind(this.kind()));
  isTicket = computed(() => this.type() === "Ticket");
  records = computed(() =>
    this.store
      .items()
      .filter(
        (x) =>
          x.id === this.record() ||
          (x.kind === this.type() && x.parent === this.project()),
      ),
  );
  /** The record the card is connected to. It rules what it says. */
  connected = computed(() =>
    this.store.items().find((x) => x.id === this.record()),
  );
  fresh = fresh;
  ngOnInit() {
    const card = this.card();
    this.kind.set(card.kind);
    this.record.set(card.record ?? "");
    this.tags.set(card.tags?.join(", "));
    this.labels.set(card.labels ?? []);
    const now = this.model();
    this.fields().reset({
      ...now,
      ...Object.fromEntries(
        Object.keys(now).flatMap((key) => {
          const value = card[key as keyof typeof now];
          return value ? [[key, value]] : [];
        }),
      ),
    });
    this.dialog().nativeElement.showModal();
    this.first().nativeElement.focus();
  }
  pickKind(kind: CardKind) {
    if (recordKind(kind) !== this.type()) this.record.set("");
    this.kind.set(kind);
    const status = this.model().status;
    const known = statuses.some((x) => x === status);
    // Tickets only know their own statuses.
    if (this.isTicket() && !known) this.setStatus(statuses[0]);
  }
  setStatus(status: string) {
    this.model.update((all) => ({ ...all, status }));
  }
  /** Fills the card in from its ticket or feature. */
  connect(id: string) {
    this.record.set(id);
    const item = this.connected();
    if (!item) return;
    const { tags, ...values } = cardOf(item);
    const text =
      item.data[this.isTicket() ? "Comprehensive description" : "Description"];
    this.tags.set(tags.join(", "));
    this.model.update((all) => ({
      ...all,
      ...Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, value ?? ""]),
      ),
      body: all.body || (text ?? "").slice(0, 500),
    }));
  }
  addLabel(field: HTMLInputElement) {
    const text = field.value.trim().slice(0, 60);
    field.value = "";
    if (!text || this.labels().length >= 20) return;
    this.labels.update((all) => [
      ...all.filter((x) => x.text !== text),
      { text, color: this.color() },
    ]);
  }
  removeLabel(text: string) {
    this.labels.update((all) => all.filter((x) => x.text !== text));
  }
  /** The card keeps what it says and goes its own way from now on. */
  detach() {
    this.record.set("");
  }
  async submit(event: Event) {
    event.preventDefault();
    if (this.busy() || this.fields().invalid()) return;
    const { href, ...rest } = this.model();
    const words = Object.fromEntries(
      Object.entries(rest).map(([key, value]) => [key, value.trim()]),
    ) as typeof rest;
    const tags = splitTags(this.tags())
      .slice(0, 30)
      .map((x) => x.slice(0, 60));
    this.busy.set(true);
    this.problem.set("");
    const problem = await this.keepRecord({ ...words, tags });
    this.busy.set(false);
    if (problem) return this.problem.set(problem);
    this.save.emit({
      ...words,
      kind: this.kind(),
      href: addressOf(href),
      labels: this.labels(),
      tags,
      record: this.record() || undefined,
    });
  }
  /** Creates the ticket or feature that is wanted, or changes the ticket. */
  private async keepRecord(card: Partial<Card>) {
    const kind = this.type();
    const item = this.connected();
    const fields = ticketFields(card);
    if (item) {
      if (!this.isTicket()) return "";
      const known = Object.keys(fields);
      return this.store.change(
        item.id,
        ({ data }) => Object.fromEntries(known.map((x) => [x, data[x] ?? ""])),
        ({ data }, values) => {
          for (const [key, value] of Object.entries(values))
            if (value) data[key] = value;
            else delete data[key];
        },
        Object.fromEntries(known.map((x) => [x, fields[x] ?? ""])),
      );
    }
    if (this.record() !== fresh || !kind) return "";
    const { text, body, status } = card;
    if (!text) return $localize`Enter a title first.`;
    const data = this.isTicket()
      ? { ...fields, "Comprehensive description": body }
      : { Description: body, "Development status": status, Tags: fields.Tags };
    const problem = await this.store.create({
      kind,
      parent: this.project(),
      title: text,
      data: only(data) as Item["data"],
    });
    if (!problem) this.record.set(this.store.latest);
    return problem;
  }
}
