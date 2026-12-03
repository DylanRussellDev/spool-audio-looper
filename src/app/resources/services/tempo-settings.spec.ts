import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DEFAULT_TEMPO_PREFERENCES, TEMPO_STORAGE_KEY } from '@resources/constants/tempo';

import { TempoSettings } from './tempo-settings';

describe('TempoSettings', () => {
  const createSettings = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    return TestBed.inject(TempoSettings);
  };

  beforeEach(() => localStorage.clear());

  it('starts with the defaults: off, 120 BPM, 4/4, 4 bars, count-in on, click off', () => {
    expect(createSettings().preferences()).toEqual(DEFAULT_TEMPO_PREFERENCES);
  });

  it('remembers changes', () => {
    createSettings().update({ isEnabled: true, bpm: 90, timeSignatureId: '6/8', bars: 8 });

    const preferences = createSettings().preferences();
    expect(preferences.isEnabled).toBe(true);
    expect(preferences.bpm).toBe(90);
    expect(preferences.timeSignatureId).toBe('6/8');
    expect(preferences.bars).toBe(8);
  });

  it('keeps BPM, bars and click volume in range, in whole numbers where needed', () => {
    const settings = createSettings();

    settings.update({ bpm: 300, bars: 0, clickVolume: 2 });
    expect(settings.preferences()).toMatchObject({ bpm: 240, bars: 1, clickVolume: 1 });

    settings.update({ bpm: 12, bars: 99.6, clickVolume: -1 });
    expect(settings.preferences()).toMatchObject({ bpm: 40, bars: 32, clickVolume: 0 });

    settings.update({ bpm: 97.4, bars: Number.NaN });
    expect(settings.preferences()).toMatchObject({ bpm: 97, bars: 32 });
  });

  it('falls back to defaults for saved values that are missing or invalid', () => {
    localStorage.setItem(
      TEMPO_STORAGE_KEY,
      JSON.stringify({ isEnabled: true, bpm: 'fast', timeSignatureId: '9/8' }),
    );

    expect(createSettings().preferences()).toEqual({
      ...DEFAULT_TEMPO_PREFERENCES,
      isEnabled: true,
    });
  });

  it('ignores saved data that is not JSON', () => {
    localStorage.setItem(TEMPO_STORAGE_KEY, '{not json');

    expect(createSettings().preferences()).toEqual(DEFAULT_TEMPO_PREFERENCES);
  });

  it('counts beats per bar by the felt pulse', () => {
    const settings = createSettings();
    const beatsFor = (timeSignatureId: '3/4' | '6/8' | '7/8' | '12/8') => {
      settings.update({ timeSignatureId });
      return settings.timeSignature().beatsPerBar;
    };

    expect(beatsFor('3/4')).toBe(3);
    expect(beatsFor('6/8')).toBe(2);
    expect(beatsFor('7/8')).toBe(7);
    expect(beatsFor('12/8')).toBe(4);
  });

  it('makes a bar grid in whole frames', () => {
    const settings = createSettings();
    settings.update({ bpm: 120, timeSignatureId: '4/4', bars: 4 });

    expect(settings.createGrid(48000)).toEqual({ bars: 4, beatsPerBar: 4, barFrames: 96000 });

    settings.update({ bpm: 70, timeSignatureId: '3/4', bars: 2 });
    // 3 beats at 70 BPM is 2.5714… s.
    expect(settings.createGrid(44100)).toEqual({ bars: 2, beatsPerBar: 3, barFrames: 113400 });
  });
});
