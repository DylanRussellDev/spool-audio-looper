import { NgOptimizedImage } from '@angular/common';
import { Component, computed, inject, viewChild } from '@angular/core';

import { InfoTip } from '@components/shared/info-tip/info-tip';
import { Knob } from '@components/shared/knob/knob';
import { FootswitchAction } from '@resources/models/track';
import { AudioEngine } from '@resources/services/audio-engine';
import { LooperStore } from '@resources/services/looper-store';
import { Playhead } from '@resources/services/playhead';
import { ShortcutKeys } from '@resources/services/shortcut-keys';

import { Alerts } from './alerts/alerts';
import { Footswitch } from './footswitch/footswitch';
import { InputPanel } from './input-panel/input-panel';
import { LoopPosition } from './loop-position/loop-position';
import { MasterReset } from './master-reset/master-reset';
import { SettingsMenu } from './settings-menu/settings-menu';
import { SetupDialog } from './setup-dialog/setup-dialog';
import { TempoControls } from './tempo-controls/tempo-controls';

@Component({
  imports: [
    Alerts,
    Footswitch,
    InfoTip,
    InputPanel,
    Knob,
    LoopPosition,
    MasterReset,
    NgOptimizedImage,
    SettingsMenu,
    SetupDialog,
    TempoControls,
  ],
  selector: 'app-looper-page',
  styleUrl: './looper-page.scss',
  templateUrl: './looper-page.html',
  host: {
    '(document:keydown)': 'handleShortcut($event)',
  },
})
export class LooperPage {
  /* --- INJECTIONS --- */

  private readonly _engine = inject(AudioEngine);
  private readonly _playhead = inject(Playhead);
  private readonly _shortcutKeys = inject(ShortcutKeys);
  private readonly _store = inject(LooperStore);

  /* --- QUERIES --- */

  private readonly _setupDialog = viewChild.required(SetupDialog);

  /* --- STATE & COMPUTED VARIABLES --- */

  // While suspended the audio clock is frozen, so nothing could be scheduled in time.
  protected readonly areFootswitchesDisabled = computed(
    () => !this.isAudioRunning() || this.isSuspended() || this._engine.isMeasuring(),
  );

  protected readonly areLoopsMuted = this._store.areLoopsMuted;
  protected readonly canRedo = this._store.canRedo;
  protected readonly canUndo = this._store.canUndo;

  /** Beats left per counting track, for the countdown on its footswitch. */
  protected readonly countInBeats = computed(() => {
    const countIn = this._playhead.countIn();
    const trackIdToBeat: Partial<Record<number, number>> = {};
    for (const trackId of countIn?.trackIds ?? []) {
      trackIdToBeat[trackId] = countIn?.beatsLeft;
    }
    return trackIdToBeat;
  });

  protected readonly historyTargetLabel = computed(() => {
    const trackId = this.lastTouchedTrackId();
    return trackId === null ? 'Touch a track to select it' : `Acts on Track ${trackId}`;
  });

  protected readonly isAudioRunning = computed(() => this._engine.status() === 'running');
  protected readonly isSuspended = this._engine.isSuspended;
  protected readonly lastTouchedTrackId = this._store.lastTouchedTrackId;
  protected readonly notice = this._store.notice;
  protected readonly tracks = this._store.tracks;

  /* --- PROTECTED METHODS --- */

  /** Z, Y, M, C and I; the footswitches handle their own number keys. */
  protected handleShortcut(event: KeyboardEvent): void {
    if (event.repeat || !this._shortcutKeys.isPlainKeyEvent(event)) {
      return;
    }
    const key = event.key.toLowerCase();
    // I opens and closes Setup, so it works inside the dialog and before audio starts.
    if (key === 'i') {
      this._setupDialog().toggle();
      return;
    }
    if (!this._shortcutKeys.isShortcutKeyEvent(event)) {
      return;
    }
    // The click is a saved setting, so C works before audio starts too.
    if (key === 'c') {
      this._store.toggleClick();
      return;
    }
    if (!this.isAudioRunning()) {
      return;
    }
    switch (key) {
      case 'z':
        this.undo();
        break;
      case 'y':
        this.redo();
        break;
      case 'm':
        this.toggleMuteAll();
        break;
    }
  }

  protected openSetup(): void {
    this._setupDialog().open();
  }

  protected pressFootswitch(trackId: number, action: FootswitchAction): void {
    this._store.pressFootswitch(trackId, action);
  }

  protected redo(): void {
    this._store.redo();
  }

  protected resetAll(): void {
    this._store.resetAll();
  }

  protected setTrackVolume(trackId: number, volume: number): void {
    this._store.setTrackVolume(trackId, volume);
  }

  protected toggleMuteAll(): void {
    this._store.toggleMuteAll();
  }

  protected undo(): void {
    this._store.undo();
  }
}
