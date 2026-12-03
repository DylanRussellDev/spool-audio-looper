import { Service, computed, inject, signal } from '@angular/core';

import {
  DEFAULT_TEMPO_PREFERENCES,
  MAX_BARS,
  MAX_BPM,
  MIN_BARS,
  MIN_BPM,
  TEMPO_STORAGE_KEY,
  TIME_SIGNATURES,
} from '@resources/constants/tempo';
import { LoopGrid, TempoPreferences } from '@resources/interfaces/tempo';
import { TimeSignatureId } from '@resources/models/tempo';

import { PreferenceStorage } from './preference-storage';

/**
 * Tempo mode's settings: tempo, time signature, loop length in bars, count-in and click.
 * Values are kept in range and remembered in this browser. Which settings may change
 * while loops exist is a looper rule, so LooperStore decides that.
 */
@Service()
export class TempoSettings {
  /* --- INJECTIONS --- */

  private readonly _storage = inject(PreferenceStorage);

  /* --- STATE & COMPUTED VARIABLES --- */

  public get preferences() {
    return this._preferences.asReadonly();
  }

  public readonly timeSignature = computed(
    () => TIME_SIGNATURES[this._preferences().timeSignatureId],
  );

  private readonly _preferences = signal<TempoPreferences>(this._readStored());

  /* --- PUBLIC METHODS --- */

  /** The bar grid for a new loop at the current settings. */
  public createGrid(sampleRate: number): LoopGrid {
    const { bpm, bars } = this._preferences();
    const { beatsPerBar } = this.timeSignature();
    return {
      bars,
      beatsPerBar,
      barFrames: Math.round(((beatsPerBar * 60) / bpm) * sampleRate),
    };
  }

  /** Applies a change, keeping every value in range, and saves the result. */
  public update(change: Partial<TempoPreferences>): void {
    const preferences = this._sanitize(change, this._preferences());
    this._preferences.set(preferences);
    this._storage.write(TEMPO_STORAGE_KEY, JSON.stringify(preferences));
  }

  /* --- PRIVATE METHODS --- */

  private _clampInteger(value: unknown, min: number, max: number, fallback: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, Math.round(value)));
  }

  private _isTimeSignatureId(value: unknown): value is TimeSignatureId {
    return typeof value === 'string' && Object.hasOwn(TIME_SIGNATURES, value);
  }

  /** The saved settings, with anything missing or invalid set to its default. */
  private _readStored(): TempoPreferences {
    const stored = this._storage.read(TEMPO_STORAGE_KEY);
    if (stored === null) {
      return { ...DEFAULT_TEMPO_PREFERENCES };
    }
    try {
      const parsed: unknown = JSON.parse(stored);
      return this._sanitize(
        typeof parsed === 'object' && parsed !== null ? parsed : {},
        DEFAULT_TEMPO_PREFERENCES,
      );
    } catch {
      return { ...DEFAULT_TEMPO_PREFERENCES };
    }
  }

  /** Takes each valid value from `value`, and the rest from `fallback`. */
  private _sanitize(
    value: Partial<Record<keyof TempoPreferences, unknown>>,
    fallback: TempoPreferences,
  ): TempoPreferences {
    const clickVolume =
      typeof value.clickVolume === 'number' && Number.isFinite(value.clickVolume)
        ? Math.min(1, Math.max(0, value.clickVolume))
        : fallback.clickVolume;
    return {
      isEnabled: typeof value.isEnabled === 'boolean' ? value.isEnabled : fallback.isEnabled,
      bpm: this._clampInteger(value.bpm, MIN_BPM, MAX_BPM, fallback.bpm),
      timeSignatureId: this._isTimeSignatureId(value.timeSignatureId)
        ? value.timeSignatureId
        : fallback.timeSignatureId,
      bars: this._clampInteger(value.bars, MIN_BARS, MAX_BARS, fallback.bars),
      isCountInEnabled:
        typeof value.isCountInEnabled === 'boolean'
          ? value.isCountInEnabled
          : fallback.isCountInEnabled,
      isClickEnabled:
        typeof value.isClickEnabled === 'boolean' ? value.isClickEnabled : fallback.isClickEnabled,
      clickVolume,
    };
  }
}
