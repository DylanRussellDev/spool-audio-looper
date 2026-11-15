import { DOCUMENT, Service, inject, signal } from '@angular/core';

import { INPUT_PANEL_STORAGE_KEY } from '@resources/constants/input-panel';

/**
 * Whether the Input section is collapsed to its compact strip. Shared by the panel's
 * button and the page's I shortcut, and remembered in this browser: a layout preference,
 * unlike the audio settings, which reset on reload.
 */
@Service()
export class InputPanelLayout {
  /* --- STATE & COMPUTED VARIABLES --- */

  public get isCollapsed() {
    return this._isCollapsed.asReadonly();
  }

  // Out of order: _isCollapsed reads this while the class is constructed.
  private readonly _storage = this._getStorage();

  private readonly _isCollapsed = signal(this._read());

  /* --- PUBLIC METHODS --- */

  public setCollapsed(isCollapsed: boolean): void {
    this._isCollapsed.set(isCollapsed);
    try {
      this._storage?.setItem(INPUT_PANEL_STORAGE_KEY, String(isCollapsed));
    } catch {
      // Storage can be full or blocked; the choice then lasts until reload.
    }
  }

  public toggle(): void {
    this.setCollapsed(!this._isCollapsed());
  }

  /* --- PRIVATE METHODS --- */

  private _getStorage(): Storage | undefined {
    const view = inject(DOCUMENT).defaultView;
    // Even reading localStorage throws when the browser blocks site data.
    try {
      return view?.localStorage;
    } catch {
      return undefined;
    }
  }

  private _read(): boolean {
    try {
      return this._storage?.getItem(INPUT_PANEL_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }
}
