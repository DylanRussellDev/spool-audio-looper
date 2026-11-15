import { Component, inject } from '@angular/core';

import { ACCENT_COLORS } from '@resources/constants/accent-color';
import { AccentColorId } from '@resources/models/accent-color';
import { AccentColor } from '@resources/services/accent-color';

/**
 * The header's gear: a native popover with display settings, for now the accent colour.
 * The popover gives Esc, click-outside and focus return for free.
 */
@Component({
  imports: [],
  selector: 'app-settings-menu',
  styleUrl: './settings-menu.scss',
  templateUrl: './settings-menu.html',
})
export class SettingsMenu {
  /* --- INJECTIONS --- */

  private readonly _accentColor = inject(AccentColor);

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly accentColors = Object.values(ACCENT_COLORS);
  protected readonly currentAccentId = this._accentColor.currentId;

  /* --- PROTECTED METHODS --- */

  protected selectAccent(id: AccentColorId): void {
    this._accentColor.select(id);
  }
}
