import { DOCUMENT, Service, inject } from '@angular/core';

/**
 * localStorage for small layout and display preferences. Browsers can block or fill
 * storage, so every call is safe: reads then give null and writes last until reload.
 */
@Service()
export class PreferenceStorage {
  /* --- STATE & COMPUTED VARIABLES --- */

  private readonly _storage = this._getStorage();

  /* --- PUBLIC METHODS --- */

  public read(key: string): string | null {
    try {
      return this._storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  public write(key: string, value: string): void {
    try {
      this._storage?.setItem(key, value);
    } catch {
      // Storage can be full or blocked; the choice then lasts until reload.
    }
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
}
