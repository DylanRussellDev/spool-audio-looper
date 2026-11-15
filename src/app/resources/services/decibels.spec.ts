import { TestBed } from '@angular/core/testing';

import { Decibels } from './decibels';

function noiseWithPeak(peak: number): Float32Array {
  const samples = new Float32Array(1000).fill(peak / 4);
  samples[500] = -peak;
  return samples;
}

describe('Decibels', () => {
  let decibels: Decibels;

  beforeEach(() => {
    decibels = TestBed.inject(Decibels);
  });

  it('converts between decibels and amplitude', () => {
    expect(decibels.toDecibels(0.1)).toBeCloseTo(-20);
    expect(decibels.fromDecibels(-40)).toBeCloseTo(0.01);
  });

  it('formats decibels with a real minus sign', () => {
    expect(decibels.formatDecibels(-52.4)).toBe('−52 dB');
    expect(decibels.formatDecibels(0)).toBe('0 dB');
  });

  it('clamps and rounds thresholds to the slider range', () => {
    expect(decibels.clampThresholdDb(-95)).toBe(-80);
    expect(decibels.clampThresholdDb(-10)).toBe(-20);
    expect(decibels.clampThresholdDb(-52.4)).toBe(-52);
  });

  it('sets the threshold 6 dB above the loudest noise', () => {
    const result = decibels.getThresholdFromNoise(noiseWithPeak(decibels.fromDecibels(-60)), 1);

    expect(result).toEqual({ noiseDb: expect.closeTo(-60), thresholdDb: -54 });
  });

  it('measures the noise before the input gain', () => {
    // Recorded at twice the gain (+6 dB): the noise itself is still at -60 dB.
    const result = decibels.getThresholdFromNoise(noiseWithPeak(2 * decibels.fromDecibels(-60)), 2);

    expect(result).toEqual({ noiseDb: expect.closeTo(-60), thresholdDb: -54 });
  });

  it('uses the lowest threshold for pure silence', () => {
    expect(decibels.getThresholdFromNoise(new Float32Array(1000), 1)).toEqual({
      noiseDb: null,
      thresholdDb: -80,
    });
  });

  it('refuses noise louder than -20 dB, which is probably playing', () => {
    expect(decibels.getThresholdFromNoise(noiseWithPeak(decibels.fromDecibels(-15)), 1)).toEqual({
      failure: 'too-loud',
    });
  });

  it('caps the threshold for loud but plausible noise', () => {
    const result = decibels.getThresholdFromNoise(noiseWithPeak(decibels.fromDecibels(-23)), 1);

    expect(result).toMatchObject({ thresholdDb: -20 });
  });
});
