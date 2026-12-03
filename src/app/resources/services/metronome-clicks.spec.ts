import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { MetronomeClicks } from './metronome-clicks';

describe('MetronomeClicks', () => {
  let clicks: MetronomeClicks;

  const peakBetween = (samples: Float32Array, start: number, end: number) =>
    samples.subarray(start, end).reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    clicks = TestBed.inject(MetronomeClicks);
  });

  it('draws one bar with a click at the start of every beat', () => {
    const samples = clicks.createBarSamples(48000, 4, 48000);

    expect(samples.length).toBe(48000);
    for (const beatStart of [0, 12000, 24000, 36000]) {
      expect(peakBetween(samples, beatStart, beatStart + 1440)).toBeGreaterThan(0.1);
    }
    // Silence between clicks.
    expect(peakBetween(samples, 2000, 11999)).toBe(0);
  });

  it('accents beat 1', () => {
    const samples = clicks.createBarSamples(48000, 4, 48000);

    expect(peakBetween(samples, 0, 1440)).toBeGreaterThan(peakBetween(samples, 12000, 13440));
  });

  it('keeps clicks inside their beat when beats are very short', () => {
    const samples = clicks.createBarSamples(700, 7, 48000);

    expect(samples.length).toBe(700);
    expect(peakBetween(samples, 600, 700)).toBeGreaterThan(0);
  });
});
