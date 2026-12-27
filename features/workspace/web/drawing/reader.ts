import {
  Component,
  ElementRef,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { Pdf } from "../documents/pdf";

/** The whole reader over the board. */
@Component({
  selector: "lit-reader",
  imports: [Pdf],
  template: `
    <dialog
      #dialog
      class="board-dialog reader-dialog"
      aria-labelledby="reader-title"
      (close)="closed.emit()"
      (keydown)="$event.stopPropagation()"
    >
      <header>
        <h2 id="reader-title">{{ name() }}</h2>
        @if (!locked()) {
          <button type="button" (click)="shown.emit(page()); close()" i18n>
            Show page {{ page() }} on the board
          </button>
        }
        <button type="button" class="primary" (click)="close()" i18n>
          Close
        </button>
      </header>
      <lit-pdf
        [name]="name()"
        [address]="address()"
        [start]="start()"
        (paged)="page.set($event)"
      />
    </dialog>
  `,
})
export class Reader implements OnInit {
  name = input.required<string>();
  address = input.required<string>();
  start = input.required<number>();
  locked = input(false);
  shown = output<number>();
  closed = output();
  page = signal(1);
  private dialog = viewChild.required<ElementRef<HTMLDialogElement>>("dialog");
  ngOnInit() {
    this.page.set(this.start());
    this.dialog().nativeElement.showModal();
  }
  close() {
    this.dialog().nativeElement.close();
  }
}
