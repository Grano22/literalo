import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { components, elementOf, type ComponentId, type Ui } from "./ui";

/** The type of what is dragged from this panel onto the board. */
export const uiType = "application/x-literalo-component";
/** The name of each component, and the words that it starts with. */
export const uiTexts: Record<ComponentId, [name: string, text: string]> = {
  button: [$localize`Button`, $localize`Continue`],
  secondary: [$localize`Quiet button`, $localize`Preview`],
  outline: [$localize`Outlined button`, $localize`Cancel`],
  danger: [$localize`Dangerous button`, $localize`Delete`],
  toggles: [$localize`Button group`, $localize`Day\n* Week\nMonth`],
  input: [$localize`Text field`, $localize`Email\nyou@example.com`],
  textarea: [$localize`Large text field`, $localize`Message\nWrite here…`],
  select: [$localize`Select field`, $localize`Country\nPoland`],
  search: [$localize`Search field`, $localize`Search…`],
  date: [$localize`Date field`, $localize`Date of delivery\n12 May 2027`],
  checkboxes: [
    $localize`Checkboxes`,
    $localize`* Send receipts\n* Send news\nShare usage data`,
  ],
  radios: [$localize`Radio buttons`, $localize`* Card\nTransfer\nInvoice`],
  switches: [$localize`Switches`, $localize`* Notifications\nDark mode`],
  slider: [$localize`Slider`, $localize`Volume\n60%`],
  form: [
    $localize`Form`,
    $localize`Create account\nIt takes one minute.\nName\nEmail\nSign up`,
  ],
  card: [
    $localize`Card`,
    $localize`Monthly report\nReady since this morning\nSales grew in all regions. The full report lists every shop.`,
  ],
  metric: [
    $localize`Key figure`,
    $localize`Revenue\n€ 45,231\n+20% this month`,
  ],
  table: [
    $localize`Table`,
    $localize`Invoice | Status | Amount\nINV-001 | Paid | € 250\nINV-002 | Pending | € 150\nINV-003 | Paid | € 350`,
  ],
  chart: [
    $localize`Bar chart`,
    $localize`Visitors\nMon 30\nTue 45\nWed 28\nThu 60\nFri 52`,
  ],
  badges: [$localize`Badges`, $localize`* New\nBeta\nArchived`],
  person: [$localize`Person with picture`, $localize`Anna Nowak\nDesigner`],
  alert: [
    $localize`Notice`,
    $localize`Payment method expires soon\nUpdate your card before 1 June.`,
  ],
  progress: [$localize`Progress`, $localize`Uploading\n70%`],
  accordion: [
    $localize`Accordion`,
    $localize`* How do I pay? | By card or transfer, in any currency.\nCan I cancel?\nWhere is my data?`,
  ],
  loading: [$localize`Loading placeholder`, ""],
  topbar: [$localize`Top bar`, $localize`Shop\n* Products\nOrders\nCustomers`],
  sidebar: [
    $localize`Side bar`,
    $localize`Shop\n* Overview\nOrders\nProducts\nCustomers\n---\nSettings\nHelp`,
  ],
  tabs: [$localize`Tabs`, $localize`* Account\nPassword\nTeam`],
  breadcrumb: [$localize`Breadcrumbs`, $localize`Home\nProducts\nShoes`],
  pagination: [$localize`Page numbers`, "1\n* 2\n3\n…\n9"],
  steps: [$localize`Steps`, $localize`Cart\n* Address\nPayment`],
  dialog: [
    $localize`Dialog`,
    $localize`Delete project?\nThis cannot be undone. All files are removed.\nCancel\nDelete`,
  ],
  menu: [
    $localize`Menu`,
    $localize`* Open\nRename | F2\nDuplicate | Ctrl D\n---\nDelete`,
  ],
  command: [
    $localize`Command list`,
    $localize`Type a command…\n* New document\nOpen settings\nInvite people\nSign out`,
  ],
  toast: [
    $localize`Short message`,
    $localize`Changes saved\nVisible to your team\nUndo`,
  ],
  tooltip: [$localize`Tooltip`, $localize`Add to library`],
};
const groupNames = {
  Actions: $localize`Actions`,
  Forms: $localize`Forms`,
  Content: $localize`Content`,
  Navigation: $localize`Navigation`,
  Overlays: $localize`Overlays`,
};

/** A component as it will look, made as small as it needs to be. */
@Component({ selector: "lit-ui-preview", template: "" })
export class UiPreview {
  ui = input.required<Ui>();
  constructor() {
    const place = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect(() => {
      const ui = this.ui();
      const by = Math.min(1, 200 / ui.width, 110 / ui.height);
      const host = elementOf(ui);
      host.style.transform = `scale(${by})`;
      host.style.transformOrigin = "0 0";
      place.style.width = ui.width * by + "px";
      place.style.height = ui.height * by + "px";
      place.replaceChildren(host);
    });
  }
}

/** Interface components to choose from. */
@Component({
  selector: "lit-ui-panel",
  imports: [UiPreview],
  template: `
    <input
      #field
      type="search"
      class="form-input"
      aria-label="Search"
      i18n-aria-label
      placeholder="Search…"
      i18n-placeholder
      [value]="query()"
      (input)="query.set(field.value)"
    />
    <div class="ui-list">
      @for (group of shown(); track group.name) {
        <h2>{{ group.name }}</h2>
        @for (x of group.list; track x.id) {
          <button
            type="button"
            draggable="true"
            [attr.aria-label]="x.name"
            (click)="pick.emit(x.id)"
            (dragstart)="drag($event, x.id)"
          >
            <lit-ui-preview aria-hidden="true" [ui]="x.ui" />
            <span>{{ x.name }}</span>
          </button>
        }
      } @empty {
        <p class="hint" role="status" i18n>Nothing has this name.</p>
      }
    </div>
  `,
})
export class UiPanel {
  color = input<string>();
  pick = output<ComponentId>();
  query = signal("");
  private all = computed(() =>
    (Object.keys(components) as ComponentId[]).map((id) => {
      const [name, text] = uiTexts[id];
      const { group, width, height } = components[id];
      const ui = { component: id, text, width, height, color: this.color() };
      return { id, name, group, ui };
    }),
  );
  shown = computed(() => {
    const words = this.query().toLowerCase().split(/\s+/);
    return Object.entries(groupNames)
      .map(([id, name]) => ({
        name,
        list: this.all().filter((x) =>
          words.every(
            (word) =>
              x.group === id &&
              (name + " " + x.name + " " + x.id).toLowerCase().includes(word),
          ),
        ),
      }))
      .filter(({ list }) => list.length);
  });
  drag(event: DragEvent, id: string) {
    event.dataTransfer!.setData(uiType, id);
    event.dataTransfer!.effectAllowed = "copy";
  }
}
