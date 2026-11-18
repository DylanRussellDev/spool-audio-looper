import { Service } from '@angular/core';

import { FORM_CONTROL_SELECTOR, MODAL_SELECTOR } from '@resources/constants/shortcut-keys';

/** Decides which key presses count as looper shortcuts. */
@Service()
export class ShortcutKeys {
  /* --- PUBLIC METHODS --- */

  /**
   * Whether a key event is a plain key press: not from a form control, and not part of a
   * browser or OS shortcut (Ctrl+Z, Cmd+Y, Alt+1...). Key repeat is checked by the
   * caller, because a key-up must still end a hold.
   */
  public isPlainKeyEvent(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return false;
    }
    return !this._isInside(event, FORM_CONTROL_SELECTOR);
  }

  /**
   * Whether a key event may trigger a looper shortcut: a plain key press, and not inside
   * an open modal dialog, which keeps the pedal behind it out of reach.
   */
  public isShortcutKeyEvent(event: KeyboardEvent): boolean {
    return this.isPlainKeyEvent(event) && !this._isInside(event, MODAL_SELECTOR);
  }

  /* --- PRIVATE METHODS --- */

  private _isInside(event: KeyboardEvent, selector: string): boolean {
    const { target } = event;
    return target instanceof Element && target.closest(selector) !== null;
  }
}
