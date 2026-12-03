import { Service } from '@angular/core';

import {
  ACCENT_CLICK_HZ,
  ACCENT_CLICK_LEVEL,
  BEAT_CLICK_HZ,
  BEAT_CLICK_LEVEL,
  CLICK_DECAY_SECONDS,
  CLICK_SECONDS,
} from '@resources/constants/tempo';

/** Draws the metronome's audio. */
@Service()
export class MetronomeClicks {
  /* --- PUBLIC METHODS --- */

  /**
   * One bar of clicks, `barFrames` long, with a click at the start of every beat: higher
   * and louder on beat 1. Looped, it plays the metronome for any number of bars.
   */
  public createBarSamples(
    barFrames: number,
    beatsPerBar: number,
    sampleRate: number,
  ): Float32Array {
    const samples = new Float32Array(barFrames);
    const clickFrames = Math.min(
      Math.round(CLICK_SECONDS * sampleRate),
      Math.floor(barFrames / beatsPerBar),
    );
    for (let beat = 0; beat < beatsPerBar; beat++) {
      const isAccent = beat === 0;
      const frequency = isAccent ? ACCENT_CLICK_HZ : BEAT_CLICK_HZ;
      const level = isAccent ? ACCENT_CLICK_LEVEL : BEAT_CLICK_LEVEL;
      const start = Math.round((beat * barFrames) / beatsPerBar);
      for (let i = 0; i < clickFrames && start + i < barFrames; i++) {
        const time = i / sampleRate;
        samples[start + i] =
          level * Math.sin(2 * Math.PI * frequency * time) * Math.exp(-time / CLICK_DECAY_SECONDS);
      }
    }
    return samples;
  }
}
