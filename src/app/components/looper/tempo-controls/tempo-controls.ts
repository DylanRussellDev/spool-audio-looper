import { Component, computed, inject } from '@angular/core';

import { InfoTip } from '@components/shared/info-tip/info-tip';
import { Knob } from '@components/shared/knob/knob';
import { ToggleSwitch } from '@components/shared/toggle-switch/toggle-switch';
import {
  MAX_BARS,
  MAX_BPM,
  MIN_BARS,
  MIN_BPM,
  TEMPO_LOCKED_NOTE,
  TIME_SIGNATURE_IDS,
} from '@resources/constants/tempo';
import { TempoPreferences } from '@resources/interfaces/tempo';
import { TimeSignatureId } from '@resources/models/tempo';
import { LooperStore } from '@resources/services/looper-store';

/**
 * Tempo mode's settings row: the Tempo toggle, then (when on) BPM, time signature, bars,
 * count-in and the metronome click. The loop-defining settings lock while tracks hold audio.
 */
@Component({
  imports: [InfoTip, Knob, ToggleSwitch],
  selector: 'app-tempo-controls',
  styleUrl: './tempo-controls.scss',
  templateUrl: './tempo-controls.html',
})
export class TempoControls {
  /* --- INJECTIONS --- */

  private readonly _store = inject(LooperStore);

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly isLocked = this._store.isTempoLocked;
  protected readonly lockedNote = TEMPO_LOCKED_NOTE;

  /** Points the locked fields at the note saying why they're locked. */
  protected readonly lockedNoteId = computed(() => (this.isLocked() ? 'tempo-locked-note' : null));

  protected readonly maxBars = MAX_BARS;
  protected readonly maxBpm = MAX_BPM;
  protected readonly minBars = MIN_BARS;
  protected readonly minBpm = MIN_BPM;
  protected readonly tempo = this._store.tempo;
  protected readonly timeSignatureIds = TIME_SIGNATURE_IDS;

  /* --- PROTECTED METHODS --- */

  protected setBars(field: HTMLInputElement): void {
    this._updateNumber(field, 'bars');
  }

  protected setBpm(field: HTMLInputElement): void {
    this._updateNumber(field, 'bpm');
  }

  protected setTimeSignature(timeSignatureId: string): void {
    this._store.updateTempo({ timeSignatureId: timeSignatureId as TimeSignatureId });
  }

  protected update(change: Partial<TempoPreferences>): void {
    this._store.updateTempo(change);
  }

  /* --- PRIVATE METHODS --- */

  /**
   * Saves a number field's value (kept in range by the settings), then shows the value
   * actually saved: an empty or out-of-range entry snaps back.
   */
  private _updateNumber(field: HTMLInputElement, setting: 'bars' | 'bpm'): void {
    this._store.updateTempo({ [setting]: field.valueAsNumber });
    field.value = String(this.tempo()[setting]);
  }
}
