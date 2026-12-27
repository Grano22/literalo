import { Component, input, output } from "@angular/core";

/** Asks for the password of a PDF. */
@Component({
  selector: "lit-pdf-lock",
  template: `
    <form class="pdf-lock" (submit)="submit($event, secret)">
      <label>
        <span i18n>This PDF is locked. Enter its password.</span>
        <input
          #secret
          class="form-input"
          type="password"
          autocomplete="off"
          aria-describedby="pdf-lock-problem"
        />
      </label>
      <p id="pdf-lock-problem" role="alert">
        @if (wrong()) {
          <ng-container i18n>This password does not open it.</ng-container>
        }
      </p>
      <button class="primary" [disabled]="busy()" i18n>Open</button>
    </form>
  `,
})
export class Lock {
  wrong = input(false);
  busy = input(false);
  entered = output<string>();
  submit(event: Event, field: HTMLInputElement) {
    event.preventDefault();
    if (this.busy()) return;
    this.entered.emit(field.value);
    field.value = "";
  }
}
