import { DOCUMENT, Service, inject, signal } from '@angular/core';

import {
  ACCENT_COLORS,
  ACCENT_COLOR_STORAGE_KEY,
  DEFAULT_ACCENT_COLOR,
} from '@resources/constants/accent-color';
import { AccentColorId } from '@resources/models/accent-color';

import { PreferenceStorage } from './preference-storage';

/**
 * The accent colour chosen in Settings (green by default). It replaces the
 * --app-color-accent pair on :root, so every component follows without knowing about
 * it, and it's remembered in this browser.
 */
@Service()
export class AccentColor {
  /* --- INJECTIONS --- */

  private readonly _root = inject(DOCUMENT).documentElement;
  private readonly _storage = inject(PreferenceStorage);

  /* --- STATE & COMPUTED VARIABLES --- */

  public get currentId() {
    return this._currentId.asReadonly();
  }

  private readonly _currentId = signal(this._readStoredId());

  /* --- CONSTRUCTOR & LIFECYCLE HOOKS --- */

  constructor() {
    this._apply(this._currentId());
  }

  /* --- PUBLIC METHODS --- */

  public select(id: AccentColorId): void {
    this._currentId.set(id);
    this._apply(id);
    this._storage.write(ACCENT_COLOR_STORAGE_KEY, id);
  }

  /* --- PRIVATE METHODS --- */

  private _apply(id: AccentColorId): void {
    const option = ACCENT_COLORS[id];
    this._root.style.setProperty('--app-color-accent', option.color);
    this._root.style.setProperty('--app-color-accent-dim', option.dimColor);
  }

  private _isAccentColorId(value: string | null): value is AccentColorId {
    return value !== null && Object.hasOwn(ACCENT_COLORS, value);
  }

  /** The saved colour, or the default when none is saved or it's no longer offered. */
  private _readStoredId(): AccentColorId {
    const stored = this._storage.read(ACCENT_COLOR_STORAGE_KEY);
    return this._isAccentColorId(stored) ? stored : DEFAULT_ACCENT_COLOR;
  }
}
