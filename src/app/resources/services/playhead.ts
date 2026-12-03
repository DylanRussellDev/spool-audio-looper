import { DOCUMENT, OnDestroy, Service, computed, inject, signal } from '@angular/core';

import { EMPTY_PLAYHEAD } from '@resources/constants/tempo';
import { CountIn, PlayheadState } from '@resources/interfaces/tempo';

import { LooperStore } from './looper-store';

/**
 * The loop position as heard, read from the audio clock once per animation frame and
 * shared by the loop ring and the footswitches, so they always agree.
 */
@Service()
export class Playhead implements OnDestroy {
  /* --- INJECTIONS --- */

  private readonly _store = inject(LooperStore);
  private readonly _view = inject(DOCUMENT).defaultView;

  /* --- STATE & COMPUTED VARIABLES --- */

  /** The count before a waiting take; changes once a beat, not every frame. */
  public readonly countIn = computed(() => this._state().countIn, {
    equal: (previous, next) => this._isSameCountIn(previous, next),
  });

  public get state() {
    return this._state.asReadonly();
  }

  private _frameId = 0;
  private readonly _state = signal<PlayheadState>(EMPTY_PLAYHEAD);

  /* --- CONSTRUCTOR & LIFECYCLE HOOKS --- */

  constructor() {
    const view = this._view;
    if (!view?.requestAnimationFrame) {
      return;
    }
    const update = () => {
      this._state.set(this._store.getPlayhead());
      this._frameId = view.requestAnimationFrame(update);
    };
    this._frameId = view.requestAnimationFrame(update);
  }

  public ngOnDestroy(): void {
    this._view?.cancelAnimationFrame?.(this._frameId);
  }

  /* --- PRIVATE METHODS --- */

  private _isSameCountIn(previous: CountIn | null, next: CountIn | null): boolean {
    if (previous === null || next === null) {
      return previous === next;
    }
    return (
      previous.beatsLeft === next.beatsLeft &&
      previous.trackIds.length === next.trackIds.length &&
      previous.trackIds.every((trackId, index) => next.trackIds[index] === trackId)
    );
  }
}
