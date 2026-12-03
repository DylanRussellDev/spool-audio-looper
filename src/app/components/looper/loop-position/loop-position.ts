import { Component, computed, inject } from '@angular/core';

import { RING_TICK_INNER_RADIUS, RING_TICK_OUTER_RADIUS } from '@resources/constants/tempo';
import { RingTick } from '@resources/interfaces/tempo';
import { AudioEngine } from '@resources/services/audio-engine';
import { LooperStore } from '@resources/services/looper-store';
import { Playhead } from '@resources/services/playhead';

/**
 * A ring that sweeps once per master loop, shared by every track. It is redrawn every
 * animation frame from the audio clock, so it tracks what you hear rather than a timer.
 * In tempo mode it also marks the bar lines, shows the bar and beat, and counts down the
 * last bar before a take starts.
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
  private readonly _playhead = inject(Playhead);
  private readonly _store = inject(LooperStore);

  /* --- STATE & COMPUTED VARIABLES --- */

  /** Beats left before a waiting take starts, shown large in the ring. */
  protected readonly countInBeat = computed(() => this._playhead.countIn()?.beatsLeft ?? null);

  protected readonly dashOffset = computed(() => 1 - (this.progress() ?? 0));

  protected readonly lengthLabel = computed(() => {
    const masterLoop = this._store.masterLoop();
    if (!masterLoop) {
      return 'No loop yet';
    }
    const seconds = (masterLoop.lengthFrames / this._engine.getSampleRate()).toFixed(1);
    const bars = masterLoop.grid?.bars;
    if (bars === undefined) {
      return `${seconds} s loop`;
    }
    return `${bars} ${bars === 1 ? 'bar' : 'bars'} · ${seconds} s`;
  });

  protected readonly positionLabel = computed(() => {
    const { barNumber, beatNumber } = this._playhead.state();
    if (this.countInBeat() !== null && barNumber === null) {
      return 'Count-in';
    }
    return barNumber === null ? '' : `Bar ${barNumber} · Beat ${beatNumber}`;
  });

  /** 0..1 through the loop, or null while nothing is playing. */
  protected readonly progress = computed(() => this._playhead.state().progress);

  /** A mark at each bar line of a tempo-mode loop of two bars or more. */
  protected readonly ticks = computed<RingTick[]>(() => {
    const bars = this._store.masterLoop()?.grid?.bars ?? 0;
    if (bars < 2) {
      return [];
    }
    return Array.from({ length: bars }, (_, bar) => {
      const angle = (2 * Math.PI * bar) / bars;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      return {
        bar,
        x1: 50 + RING_TICK_INNER_RADIUS * cos,
        y1: 50 + RING_TICK_INNER_RADIUS * sin,
        x2: 50 + RING_TICK_OUTER_RADIUS * cos,
        y2: 50 + RING_TICK_OUTER_RADIUS * sin,
      };
    });
  });
}
