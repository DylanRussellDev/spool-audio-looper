import { Component, input } from '@angular/core';

let nextLevelMeterId = 0;

@Component({
  imports: [],
  selector: 'app-level-meter',
  styleUrl: './level-meter.scss',
  templateUrl: './level-meter.html',
})
export class LevelMeter {
  /* --- INPUTS & MODELS --- */

  public readonly isClipping = input(false);

  /** Fades the bar, e.g. while a gate is holding the signal back. */
  public readonly isDimmed = input(false);

  /** False keeps the label for screen readers only, for a compact strip where the bar speaks
   * for itself. */
  public readonly isLabelVisible = input(true);

  public readonly label = input.required<string>();

  /** Position of a threshold line, 0..1, or null for none. Visual only: the control that
   * sets the threshold describes it. */
  public readonly marker = input<number | null>(null);

  /** Meter position, 0..1. */
  public readonly value = input.required<number>();

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly labelId = `level-meter-label-${nextLevelMeterId++}`;
}
