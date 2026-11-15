import { Service } from '@angular/core';

import {
  AGREEMENT_SECONDS,
  CLICK_AMPLITUDE,
  CLICK_DECAY_SECONDS,
  CLICK_FREQUENCY_HZ,
  CLICK_SECONDS,
  MIN_AGREEING_CLICKS,
  MIN_CLICK_PEAK,
  MIN_PEAK_TO_AVERAGE,
  ONSET_FRACTION,
} from '@resources/constants/latency-calibration';
import { ClickLatencyResult } from '@resources/models/latency-calibration';

// Latency calibration: play clicks, record the input, and find how long each click takes
// to come back. That round trip (output latency + input latency) is exactly how late
// your playing reaches the recorder relative to the loop you hear, so it is the value
// the latency compensation setting needs.

/** Plays test clicks and measures how long they take to come back on the input. */
@Service()
export class LatencyCalibration {
  /* --- PUBLIC METHODS --- */

  /**
   * A short tone burst that starts at full level and dies away fast. The instant attack
   * gives a sharp, easy-to-find onset; the tone survives speakers and mics better than a
   * single-sample impulse would.
   */
  public createClickSamples(sampleRate: number): Float32Array {
    const samples = new Float32Array(Math.round(CLICK_SECONDS * sampleRate));
    for (let i = 0; i < samples.length; i++) {
      const time = i / sampleRate;
      samples[i] =
        CLICK_AMPLITUDE *
        Math.sin(2 * Math.PI * CLICK_FREQUENCY_HZ * time) *
        Math.exp(-time / CLICK_DECAY_SECONDS);
    }
    return samples;
  }

  /**
   * Finds each click in the recording and returns the agreed round-trip latency.
   * `clickOffsets` are where each click was played, in frames from the recording's start;
   * each is searched for in the `windowFrames` after it.
   */
  public measureClickLatency(
    samples: Float32Array,
    clickOffsets: readonly number[],
    windowFrames: number,
    sampleRate: number,
  ): ClickLatencyResult {
    const detections = clickOffsets
      .map((offset) => this._findOnset(samples, offset, windowFrames))
      .filter((delay) => delay !== null);
    if (detections.length < MIN_AGREEING_CLICKS) {
      return { failure: 'no-signal' };
    }

    // The median ignores a click or two masked by noise; the rest must agree with it.
    const median = this._getMedian(detections);
    const tolerance = AGREEMENT_SECONDS * sampleRate;
    const agreeing = detections.filter((delay) => Math.abs(delay - median) <= tolerance);
    if (agreeing.length < MIN_AGREEING_CLICKS) {
      return { failure: 'inconsistent' };
    }
    return { latencyFrames: Math.round(this._getMedian(agreeing)) };
  }

  /* --- PRIVATE METHODS --- */

  /** Frames from `offset` to the click's onset in the window, or null if there is no click. */
  private _findOnset(samples: Float32Array, offset: number, windowFrames: number): number | null {
    const end = Math.min(samples.length, offset + windowFrames);
    let peak = 0;
    let sum = 0;
    for (let i = offset; i < end; i++) {
      const level = Math.abs(samples[i] ?? 0);
      peak = Math.max(peak, level);
      sum += level;
    }
    const average = sum / Math.max(1, end - offset);
    if (peak < MIN_CLICK_PEAK || peak < average * MIN_PEAK_TO_AVERAGE) {
      return null;
    }

    // Absolute level, because some interfaces invert polarity.
    const threshold = peak * ONSET_FRACTION;
    for (let i = offset; i < end; i++) {
      if (Math.abs(samples[i] ?? 0) >= threshold) {
        return i - offset;
      }
    }
    return null;
  }

  private _getMedian(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1
      ? (sorted[middle] ?? 0)
      : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  }
}
