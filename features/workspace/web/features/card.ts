import {
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
} from "@angular/core";
import { isDropped, type Item } from "../../../../packages/shared";
import { label, spoken } from "../labels";
import { splitTags } from "../tags";
import { Workspace } from "../workspace";
import { SearchHighlight } from "../search-highlight";
import { ago } from "./history";

/** Tickets of a feature, how many of them count, and how many are finished. */
export function progress(items: Item[], feature: string) {
  const tickets = items.filter((item) => item.data.Feature === feature);
  const done = tickets.filter(({ data }) =>
    ["Merged", "Released"].includes(data.Status),
  ).length;
  const count = tickets.filter(({ data }) => !isDropped(data.Status)).length;
  return { tickets, count, done };
}

@Component({
  selector: "lit-feature-card",
  imports: [SearchHighlight],
  template: `
    @let item = feature();
    <article class="feature-card">
      <div class="feature-badges">
        @if (item.data["Version"]) {
          <span class="badge mono">
            <lit-search-highlight
              [text]="item.data['Version']"
              [terms]="terms()"
            />
          </span>
        }
        @if (item.data["State"]; as state) {
          <span
            class="badge"
            [class.stable]="state === 'Stable'"
            [class.experimental]="state === 'Experimental'"
          >
            <lit-search-highlight [text]="label(state)" [terms]="terms()" />
          </span>
        }
        @if (item.data["Development status"]) {
          <span class="badge">
            <lit-search-highlight
              [text]="item.data['Development status']"
              [terms]="terms()"
            />
          </span>
        }
      </div>
      <h2>
        <button type="button" class="link" (click)="view.emit()">
          <lit-search-highlight [text]="item.title" [terms]="terms()" />
        </button>
      </h2>
      @if (item.data["Description"]) {
        <p class="feature-lead">
          <lit-search-highlight
            [text]="item.data['Description']"
            [terms]="terms()"
          />
        </p>
      } @else {
        <p class="feature-lead none" i18n>No description yet</p>
      }
      @if (tags().length) {
        <div class="flex flex-wrap gap-2">
          @for (tag of tags(); track $index) {
            <span class="tag-chip">
              <lit-search-highlight [text]="tag" [terms]="terms()" />
            </span>
          }
        </div>
      }
      <dl class="feature-facts">
        @for (field of facts; track field) {
          @if (item.data[field]; as value) {
            <div>
              <dt>{{ label(field) }}</dt>
              <dd>
                @if (field === "Availability") {
                  @for (part of value.split(", "); track part) {
                    <span class="fact-part">
                      <lit-search-highlight
                        [text]="label(part)"
                        [terms]="terms()"
                      />
                    </span>
                  }
                } @else {
                  <lit-search-highlight [text]="value" [terms]="terms()" />
                }
              </dd>
            </div>
          }
        }
      </dl>
      @if (work().count) {
        <div class="feature-progress">
          <span i18n>{{ work().done }} of {{ work().count }} tickets done</span>
          <progress
            [value]="work().done"
            [max]="work().count"
            aria-hidden="true"
          ></progress>
        </div>
      }
      <footer>
        <span>
          @if (last(); as point) {
            <time [attr.datetime]="point.at">{{ ago(point.at, locale) }}</time>
          } @else {
            <ng-container i18n>No recorded changes</ng-container>
          }
          @if (item.data["Last change"]; as commit) {
            · <code>{{ commit.slice(0, 7) }}</code>
          }
        </span>
        <button
          type="button"
          class="soft"
          [attr.aria-label]="spoken.view(item.title)"
          (click)="view.emit()"
          i18n
        >
          View
        </button>
      </footer>
    </article>
  `,
})
export class FeatureCard {
  label = label;
  spoken = spoken;
  ago = ago;
  locale = inject(LOCALE_ID);
  store = inject(Workspace);
  feature = input.required<Item>();
  terms = input<string[]>([]);
  view = output();
  facts = ["Category", "Since", "Release planned", "Availability"];
  tags = computed(() => splitTags(this.feature().data["Tags"]));
  last = computed(() => this.feature().history?.at(-1));
  work = computed(() => progress(this.store.items(), this.feature().id));
}
