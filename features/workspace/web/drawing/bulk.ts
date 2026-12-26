import {
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  OnInit,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { Swatches, type Swatch } from "./parts";
import { guess, mostNotes, split, type Separator } from "./split";

export type Bulk = { texts: string[]; stack: boolean; colors: string[] };

/** Turns copied text into many sticky notes. */
@Component({
  selector: "lit-bulk",
  imports: [Swatches],
  templateUrl: "./bulk.html",
})
export class BulkNotes implements OnInit {
  colors = input.required<Swatch[]>();
  /** The color that notes have at the moment. */
  color = input.required<string>();
  /** Text that was just pasted. */
  given = input("");
  add = output<Bulk>();
  closed = output();
  private dialog = viewChild.required<ElementRef<HTMLDialogElement>>("dialog");
  private field = viewChild.required<ElementRef<HTMLTextAreaElement>>("field");

  separators: { value: Separator; name: string }[] = [
    { value: "lines", name: $localize`New lines` },
    { value: "blank", name: $localize`Empty lines` },
    { value: "bullets", name: $localize`Bullet points` },
    { value: "commas", name: $localize`Commas` },
    { value: "tabs", name: $localize`Tabs and cells` },
    { value: "own", name: $localize`Own separator` },
  ];
  text = linkedSignal(() => this.given());
  by = linkedSignal<Separator>(() => guess(this.given()));
  own = signal("---");
  empty = signal(10);
  stack = signal(false);
  mixed = signal(false);
  fill = linkedSignal(() => this.color());
  problem = signal("");
  most = mostNotes;
  private all = computed(() => split(this.text(), this.by(), this.own()));
  texts = computed(() => this.all().slice(0, mostNotes));
  left = computed(() => this.all().length - this.texts().length);
  count = computed(() =>
    this.text().trim() ? this.texts().length : this.empty(),
  );
  shown = computed(() =>
    this.texts()
      .slice(0, 12)
      .map((text, i) => ({
        text,
        fill: this.fills()[i % this.fills().length],
      })),
  );
  fills = computed(() =>
    this.mixed() && !this.stack()
      ? this.colors().map((x) => x.value)
      : [this.fill()],
  );
  ngOnInit() {
    this.dialog().nativeElement.showModal();
    this.field().nativeElement.focus();
  }
  /** Text that is pasted into an empty field tells its separator. */
  pasted(event: ClipboardEvent) {
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!this.text().trim() && text) this.by.set(guess(text));
  }
  async paste() {
    this.problem.set("");
    try {
      const text = await navigator.clipboard.readText();
      this.text.set(text);
      this.by.set(guess(text));
      if (!text.trim())
        this.problem.set($localize`The clipboard holds no text.`);
    } catch {
      this.problem.set(
        $localize`The browser did not allow reading the clipboard. Paste into the field instead.`,
      );
    }
  }
  setEmpty(value: string) {
    this.empty.set(Math.max(1, Math.min(100, Math.round(Number(value)) || 1)));
  }
  submit(event: Event) {
    event.preventDefault();
    if (!this.count()) return;
    const texts = this.text().trim()
      ? this.texts()
      : Array<string>(this.empty()).fill("");
    this.add.emit({ texts, stack: this.stack(), colors: this.fills() });
  }
}
