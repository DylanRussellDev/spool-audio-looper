import { Component, input, model } from '@angular/core';

let nextToggleSwitchId = 0;

@Component({
  imports: [],
  selector: 'app-toggle-switch',
  styleUrl: './toggle-switch.scss',
  templateUrl: './toggle-switch.html',
})
export class ToggleSwitch {
  /* --- INPUTS & MODELS --- */

  public readonly checked = model(false);
  public readonly disabled = input(false);
  public readonly label = input.required<string>();

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly inputId = `toggle-switch-${nextToggleSwitchId++}`;

  /* --- PROTECTED METHODS --- */

  protected setChecked(isChecked: boolean): void {
    this.checked.set(isChecked);
  }
}
