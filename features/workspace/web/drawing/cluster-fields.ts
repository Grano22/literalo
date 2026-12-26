import { Component, input, output, signal } from "@angular/core";
import type { By } from "./arrange";

export type Clustering = { by: By; fragments: string[]; framed: boolean };
/** Asks what the chosen objects are sorted by. */
@Component({
  selector: "lit-cluster-fields",
  template: `
    <h2 i18n>Cluster by</h2>
    <div class="choices" role="group" aria-label="Cluster by" i18n-aria-label>
      @for (x of ways; track x.by) {
        <button type="button" (click)="start(x.by)">{{ x.name }}</button>
      }
    </div>
    <form (submit)="$event.preventDefault(); start('words', words.value)">
      <label for="cluster-words" i18n
        >Fragments of text, separated by commas</label
      >
      <input
        #words
        id="cluster-words"
        class="form-input"
        autocomplete="off"
        maxlength="500"
        placeholder="price, speed"
        i18n-placeholder
        [value]="shared().join(', ')"
      />
      <button class="primary" i18n>Cluster by text</button>
    </form>
    <label class="switch-line">
      <input
        type="checkbox"
        class="form-checkbox"
        [checked]="framed()"
        (change)="framed.set($any($event.target).checked)"
      />
      <ng-container i18n>Frames with names</ng-container>
    </label>
  `,
})
export class ClusterFields {
  /** Words that several of the objects have. */
  shared = input<string[]>([]);
  cluster = output<Clustering>();
  framed = signal(true);
  ways: { by: By; name: string }[] = [
    { by: "color", name: $localize`Color` },
    { by: "font", name: $localize`Font` },
    { by: "author", name: $localize`Author` },
    { by: "label", name: $localize`Label` },
  ];
  start(by: By, text = "") {
    const parts = text.split(",").flatMap((x) => x.trim() || []);
    const fragments = [...new Set(parts)].slice(0, 30);
    if (by === "words" && !fragments.length) return;
    this.cluster.emit({ by, fragments, framed: this.framed() });
  }
}
