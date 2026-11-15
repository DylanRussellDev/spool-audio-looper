import { Component, DOCUMENT, DestroyRef, computed, inject, signal } from '@angular/core';

import { AudioEngine } from '@resources/services/audio-engine';
import { LooperStore } from '@resources/services/looper-store';

/**
 * A ring that sweeps once per master loop, shared by every track. It is redrawn every
 * animation frame from the audio clock, so it tracks what you hear rather than a timer.
 */
@Component({
  imports: [],
  selector: 'app-loop-position',
  styleUrl: './loop-position.scss',
  templateUrl: './loop-position.html',
})
export class LoopPosition {
  /* --- INJECTIONS --- */

  private readonly _engine = inject(AudioEngine);
  private readonly _store = inject(LooperStore);

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly dashOffset = computed(() => 1 - (this.progress() ?? 0));

  protected readonly lengthLabel = computed(() => {
    const masterLoop = this._store.masterLoop();
    if (!masterLoop) {
      return 'No loop yet';
    }
    const seconds = masterLoop.lengthFrames / this._engine.getSampleRate();
    return `${seconds.toFixed(1)} s loop`;
  });

  /** 0..1 through the loop, or null while nothing is playing. */
  protected readonly progress = signal<number | null>(null);

  /* --- CONSTRUCTOR & LIFECYCLE HOOKS --- */

  constructor() {
    const view = inject(DOCUMENT).defaultView;
    if (!view?.requestAnimationFrame) {
      return;
    }
    let frameId = 0;
    const update = () => {
      this.progress.set(this._store.getLoopProgress());
      frameId = view.requestAnimationFrame(update);
    };
    frameId = view.requestAnimationFrame(update);
    inject(DestroyRef).onDestroy(() => view.cancelAnimationFrame(frameId));
  }
}
