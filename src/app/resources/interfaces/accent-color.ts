import { AccentColorId } from '@resources/models/accent-color';

export interface AccentColorOption {
  /** Bright colour: lit LEDs, text, sweeps. At least 4.5:1 on every panel background. */
  readonly color: string;
  /** Unlit version: stopped LEDs and the On toggle's track. */
  readonly dimColor: string;
  readonly id: AccentColorId;
  readonly label: string;
}
