import { Service } from '@angular/core';

import {
  GATE_MAX_THRESHOLD_DB,
  GATE_MIN_THRESHOLD_DB,
  MAX_NOISE_DB,
  NOISE_MARGIN_DB,
} from '@resources/constants/noise-gate';
import { NoiseThresholdResult } from '@resources/models/noise-gate';

// Noise gate settings and noise detection. The gate itself runs in the recorder worklet
// (public/worklets/recorder-processor.js); this file holds the main-thread maths.

/** Decibel conversions and the noise gate's threshold maths. */
@Service()
export class Decibels {
  /* --- PUBLIC METHODS --- */

  /** Clamps and rounds a threshold to what the slider offers. */
  public clampThresholdDb(decibels: number): number {
    return Math.min(GATE_MAX_THRESHOLD_DB, Math.max(GATE_MIN_THRESHOLD_DB, Math.round(decibels)));
  }

  /** Formats decibels with a real minus sign, which reads better and is read out as "minus". */
  public formatDecibels(decibels: number): string {
    const rounded = Math.round(decibels);
    return `${rounded < 0 ? '−' : ''}${Math.abs(rounded)} dB`;
  }

  public fromDecibels(decibels: number): number {
    return 10 ** (decibels / 20);
  }

  /**
   * Picks a threshold just above the loudest sample in a quiet recording. The recording is
   * taken after the input gain, so the gain is divided back out: the gate compares the
   * signal before the gain, which keeps the threshold valid when the gain changes.
   */
  public getThresholdFromNoise(samples: Float32Array, inputGain: number): NoiseThresholdResult {
    let peak = 0;
    for (const sample of samples) {
      peak = Math.max(peak, Math.abs(sample));
    }
    if (peak === 0 || inputGain <= 0) {
      return { noiseDb: null, thresholdDb: GATE_MIN_THRESHOLD_DB };
    }
    const noiseDb = this.toDecibels(peak / inputGain);
    if (noiseDb > MAX_NOISE_DB) {
      return { failure: 'too-loud' };
    }
    return { noiseDb, thresholdDb: this.clampThresholdDb(noiseDb + NOISE_MARGIN_DB) };
  }

  public toDecibels(amplitude: number): number {
    return 20 * Math.log10(amplitude);
  }
}
