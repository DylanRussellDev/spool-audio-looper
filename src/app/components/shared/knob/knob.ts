import { Component, computed, input, model } from '@angular/core';

import { DRAG_PIXELS_FOR_FULL_TURN, KNOB_STEP } from '@resources/constants/knob';
import { KnobDrag } from '@resources/interfaces/knob';
import { KnobSize } from '@resources/models/knob';

/**
 * A rotary knob for a 0..max value, shown as a percentage. Under the drawn knob sits a real
 * (invisible) range input, so keyboard, screen readers and form tools get a native slider;
 * the pointer turns it by dragging up/down or left/right, as on hardware, rather than
 * jumping to the click. The projected content is the label.
 */
@Component({
  imports: [],
  selector: 'app-knob',
  styleUrl: './knob.scss',
  templateUrl: './knob.html',
  host: {
    '[class.is-small]': 'size() === "small"',
  },
})
export class Knob {
  /* --- INPUTS & MODELS --- */

  public readonly disabled = input(false);
  public readonly inputId = input.required<string>();

  /** The top of the range; 1 is 100%. */
  public readonly max = input(1);

  public readonly size = input<KnobSize>('regular');
  public readonly value = model(1);

  /* --- STATE & COMPUTED VARIABLES --- */

  /** How far round the knob is, 0..1, for the drawing. */
  protected readonly turn = computed(() => this.value() / this.max());

  protected readonly valuePercent = computed(() => Math.round(this.value() * 100));
  protected readonly step = KNOB_STEP;

  private _drag: KnobDrag | undefined;

  /* --- PROTECTED METHODS --- */

  protected drag(event: PointerEvent): void {
    const drag = this._drag;
    if (!drag || event.pointerId !== drag.pointerId) {
      return;
    }
    // Screen y grows downwards, so moving up turns the knob up.
    const distance = event.clientX - drag.startX + (drag.startY - event.clientY);
    const value = drag.startValue + (distance / DRAG_PIXELS_FOR_FULL_TURN) * this.max();
    const stepped = Math.round(value / KNOB_STEP) * KNOB_STEP;
    const clamped = Math.min(this.max(), Math.max(0, Number(stepped.toFixed(2))));
    if (clamped !== this.value()) {
      this.value.set(clamped);
    }
  }

  protected endDrag(): void {
    this._drag = undefined;
  }

  protected setValue(value: number): void {
    this.value.set(value);
  }

  protected startDrag(event: PointerEvent): void {
    if (event.button !== 0 || this.disabled() || !(event.target instanceof HTMLInputElement)) {
      return;
    }
    // Stops the native slider jumping to where the knob was clicked.
    event.preventDefault();
    event.target.focus();
    event.target.setPointerCapture?.(event.pointerId);
    this._drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startValue: this.value(),
    };
  }
}
