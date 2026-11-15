import { Service, inject, signal } from '@angular/core';

import { INPUT_PANEL_STORAGE_KEY } from '@resources/constants/input-panel';

import { PreferenceStorage } from './preference-storage';

/**
 * Whether the Input section is collapsed to its compact strip. Shared by the panel's
 * button and the page's I shortcut, and remembered in this browser: a layout preference,
 * unlike the audio settings, which reset on reload.
 */
@Service()
export class InputPanelLayout {
  /* --- INJECTIONS --- */

  private readonly _storage = inject(PreferenceStorage);

  /* --- STATE & COMPUTED VARIABLES --- */

  public get isCollapsed() {
    return this._isCollapsed.asReadonly();
  }

  private readonly _isCollapsed = signal(this._storage.read(INPUT_PANEL_STORAGE_KEY) === 'true');

  /* --- PUBLIC METHODS --- */

  public setCollapsed(isCollapsed: boolean): void {
    this._isCollapsed.set(isCollapsed);
    this._storage.write(INPUT_PANEL_STORAGE_KEY, String(isCollapsed));
  }

  public toggle(): void {
    this.setCollapsed(!this._isCollapsed());
  }
}
