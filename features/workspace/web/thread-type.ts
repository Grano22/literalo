import { Component, computed, input } from "@angular/core";
import { threadTypes } from "../../../packages/shared";
import { optionIcon } from "./editor";
import { label } from "./labels";
import { SearchHighlight } from "./search-highlight";

export const defaultThread = threadTypes[0];
/** Discussions from before types existed are general ones. */
export const threadType = (value?: string) => value || defaultThread;

/** The icon and name of a thread type. Its color comes from the class. */
@Component({
  selector: "lit-thread-type",
  imports: [SearchHighlight],
  host: { "[class]": "'thread thread-' + index()" },
  template: `
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path [attr.d]="optionIcon(type(), 0)" />
    </svg>
    <lit-search-highlight [text]="label(type())" [terms]="terms()" />
  `,
})
export class ThreadType {
  optionIcon = optionIcon;
  label = label;
  value = input<string>();
  terms = input<string[]>([]);
  type = computed(() => threadType(this.value()));
  index = computed(() =>
    Math.max(
      0,
      threadTypes.findIndex((x) => x === this.type()),
    ),
  );
}
