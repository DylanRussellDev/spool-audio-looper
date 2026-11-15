import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, timer } from 'rxjs';

import { CONFIRM_WINDOW_MS } from '@resources/constants/master-reset';

/**
 * Two-step button: the first press arms it, a second press within CONFIRM_WINDOW_MS
 * confirms. Clearing everything can't be undone, so one stray click must not do it.
 */
@Component({
  imports: [],
  selector: 'app-master-reset',
  styleUrl: './master-reset.scss',
  templateUrl: './master-reset.html',
})
export class MasterReset {
  /* --- INJECTIONS --- */

  private readonly _destroyRef = inject(DestroyRef);

  /* --- INPUTS & MODELS --- */

  public readonly disabled = input(false);

  /* --- OUTPUTS (EVENTS) --- */

  public readonly confirmed = output<void>();

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly isArmed = signal(false);
  protected readonly label = computed(() => (this.isArmed() ? 'Confirm reset' : 'Master Reset'));

  protected readonly statusMessage = computed(() =>
    this.isArmed() ? 'Press again within 3 seconds to stop and clear all tracks.' : '',
  );

  private _disarmTimer: Subscription | undefined;

  /* --- PROTECTED METHODS --- */

  protected disarm(): void {
    this._disarmTimer?.unsubscribe();
    this.isArmed.set(false);
  }

  protected press(): void {
    if (this.isArmed()) {
      this.disarm();
      this.confirmed.emit();
      return;
    }
    this.isArmed.set(true);
    this._disarmTimer = timer(CONFIRM_WINDOW_MS)
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe(() => this.disarm());
  }
}
