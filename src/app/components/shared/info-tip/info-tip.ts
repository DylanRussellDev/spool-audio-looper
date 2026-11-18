import { Component, computed, input } from '@angular/core';

/**
 * A small button that opens help text in a native popover beside it. The popover gives
 * Esc, click-outside and focus return for free. The projected content is the help text.
 */
@Component({
  imports: [],
  selector: 'app-info-tip',
  styleUrl: './info-tip.scss',
  templateUrl: './info-tip.html',
})
export class InfoTip {
  /* --- INPUTS & MODELS --- */

  /** Shows the label as the button's text instead of an "i" icon. */
  public readonly isLabelVisible = input(false);

  /** The button's name, e.g. "About the noise gate". */
  public readonly label = input.required<string>();

  /** Unique on the page; the popover's id. */
  public readonly tipId = input.required<string>();

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly popoverId = computed(() => `${this.tipId()}-popover`);
}
