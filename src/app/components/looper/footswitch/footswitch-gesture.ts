import { Observable, Subject, Subscription, timer } from 'rxjs';

import { DOUBLE_TAP_WINDOW_MS, HOLD_DURATION_MS } from '@resources/constants/footswitch';
import { FootswitchAction } from '@resources/models/track';

/**
 * Turns raw press/release signals into footswitch actions. Kept free of DOM details so
 * pointer, keyboard and (later) global shortcut input can all share it.
 *
 * - Released before HOLD_DURATION_MS: 'tap', fired immediately on release. Taps are
 *   never delayed to wait for a possible double-tap, because recording timing matters.
 * - A second tap within DOUBLE_TAP_WINDOW_MS of the first: 'double-tap' instead of 'tap'.
 * - Held for HOLD_DURATION_MS: 'hold', fired while still held; the release is ignored.
 */
export class FootswitchGesture {
  /* --- STATE & COMPUTED VARIABLES --- */

  public get actions$(): Observable<FootswitchAction> {
    return this._actions.asObservable();
  }

  private readonly _actions = new Subject<FootswitchAction>();
  private _doubleTapWindow: Subscription | undefined;
  private _holdTimer: Subscription | undefined;
  private _isHeld = false;
  private _isPressed = false;

  /* --- PUBLIC METHODS --- */

  public cancel(): void {
    this._isPressed = false;
    this._holdTimer?.unsubscribe();
  }

  public destroy(): void {
    this.cancel();
    this._closeDoubleTapWindow();
    this._actions.complete();
  }

  public press(): void {
    if (this._isPressed) {
      return;
    }
    this._isPressed = true;
    this._isHeld = false;
    this._holdTimer = timer(HOLD_DURATION_MS).subscribe(() => {
      this._isHeld = true;
      this._closeDoubleTapWindow();
      this._actions.next('hold');
    });
  }

  public release(): void {
    if (!this._isPressed) {
      return;
    }
    this._isPressed = false;
    this._holdTimer?.unsubscribe();
    if (this._isHeld) {
      return;
    }

    if (this._isDoubleTapWindowOpen()) {
      this._closeDoubleTapWindow();
      this._actions.next('double-tap');
      return;
    }
    this._actions.next('tap');
    this._doubleTapWindow = timer(DOUBLE_TAP_WINDOW_MS).subscribe();
  }

  /* --- PRIVATE METHODS --- */

  private _closeDoubleTapWindow(): void {
    this._doubleTapWindow?.unsubscribe();
    this._doubleTapWindow = undefined;
  }

  private _isDoubleTapWindowOpen(): boolean {
    return this._doubleTapWindow !== undefined && !this._doubleTapWindow.closed;
  }
}
