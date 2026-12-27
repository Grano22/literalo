import {
  Component,
  ElementRef,
  input,
  OnInit,
  output,
  viewChild,
} from "@angular/core";
import { Lock } from "../documents/lock";

/** Asks for the password of a document on the board. */
@Component({
  selector: "lit-unlock",
  imports: [Lock],
  template: `
    <dialog
      #dialog
      class="board-dialog unlock-dialog"
      aria-labelledby="unlock-title"
      (cancel)="$event.preventDefault(); closed.emit()"
      (keydown)="$event.stopPropagation()"
      (click)="$event.stopPropagation()"
    >
      <header>
        <h2 id="unlock-title">{{ name() }}</h2>
        <button type="button" (click)="closed.emit()" i18n>Cancel</button>
      </header>
      <lit-pdf-lock
        [wrong]="wrong()"
        [busy]="busy()"
        (entered)="entered.emit($event)"
      />
      <p class="hint" i18n>
        The password is not stored. Others see a lock in place of the pages,
        also in the saved illustration.
      </p>
    </dialog>
  `,
})
export class Unlock implements OnInit {
  name = input.required<string>();
  wrong = input(false);
  busy = input(false);
  entered = output<string>();
  closed = output();
  private dialog = viewChild.required<ElementRef<HTMLDialogElement>>("dialog");
  ngOnInit() {
    const { nativeElement } = this.dialog();
    nativeElement.showModal();
    nativeElement.querySelector("input")?.focus();
  }
}
