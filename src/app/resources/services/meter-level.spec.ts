import { TestBed } from '@angular/core/testing';

import { MeterLevel } from './meter-level';

describe('MeterLevel', () => {
  let meterLevel: MeterLevel;

  beforeEach(() => {
    meterLevel = TestBed.inject(MeterLevel);
  });

  it('maps silence to 0 and full scale to 1', () => {
    expect(meterLevel.toMeterLevel(0)).toBe(0);
    expect(meterLevel.toMeterLevel(1)).toBe(1);
  });

  it('maps -30 dBFS to the middle of the meter', () => {
    expect(meterLevel.toMeterLevel(10 ** (-30 / 20))).toBeCloseTo(0.5);
  });

  it('clamps levels below the meter floor', () => {
    expect(meterLevel.toMeterLevel(10 ** (-80 / 20))).toBe(0);
  });

  it('flags peaks at full scale as clipping', () => {
    expect(meterLevel.isClipping(0.5)).toBe(false);
    expect(meterLevel.isClipping(1)).toBe(true);
  });
});
