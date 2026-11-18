import { Component, computed, inject } from '@angular/core';

import { Knob } from '@components/shared/knob/knob';
import { LevelMeter } from '@components/shared/level-meter/level-meter';
import { ToggleSwitch } from '@components/shared/toggle-switch/toggle-switch';
import { MAX_INPUT_GAIN } from '@resources/constants/input-panel';
import { AudioEngine } from '@resources/services/audio-engine';
import { Decibels } from '@resources/services/decibels';
import { MeterLevel } from '@resources/services/meter-level';

/**
 * The input strip in the top bar: Enable audio until audio runs, then the device, input
 * meter, gain knob and Monitor. Everything set once lives in the Setup dialog.
 */
@Component({
  imports: [Knob, LevelMeter, ToggleSwitch],
  selector: 'app-input-panel',
  styleUrl: './input-panel.scss',
  templateUrl: './input-panel.html',
})
export class InputPanel {
  /* --- INJECTIONS --- */

  private readonly _decibels = inject(Decibels);
  private readonly _engine = inject(AudioEngine);
  private readonly _meterLevel = inject(MeterLevel);

  /* --- STATE & COMPUTED VARIABLES --- */

  // The meter reads after the input gain, so the threshold is shown there too.
  protected readonly gateMarker = computed(() => {
    const decibels = this._engine.gateThresholdDb();
    return decibels === null
      ? null
      : this._meterLevel.toMeterLevel(this._decibels.fromDecibels(decibels) * this.inputGain());
  });

  protected readonly inputDevices = this._engine.inputDevices;
  protected readonly inputGain = this._engine.inputGain;

  protected readonly isGainDisabled = computed(
    () => !this.isRunning() || this._engine.isDetectingNoise(),
  );

  protected readonly isGateClosed = computed(
    () => this._engine.gateThresholdDb() !== null && !this._engine.isGateOpen(),
  );

  protected readonly isInputClipping = computed(() =>
    this._meterLevel.isClipping(this._engine.inputLevel().peak),
  );

  protected readonly isMonitorEnabled = this._engine.isMonitorEnabled;
  protected readonly isRunning = computed(() => this._engine.status() === 'running');
  protected readonly isStarting = computed(() => this._engine.status() === 'starting');
  protected readonly maxInputGain = MAX_INPUT_GAIN;

  protected readonly meterLevel = computed(() =>
    this._meterLevel.toMeterLevel(this._engine.inputLevel().peak),
  );

  protected readonly selectedDeviceId = this._engine.selectedDeviceId;

  protected readonly startButtonLabel = computed(() =>
    this.isStarting() ? 'Starting…' : 'Enable audio',
  );

  /* --- PROTECTED METHODS --- */

  protected selectDevice(deviceId: string): void {
    void this._engine.selectDevice(deviceId);
  }

  protected setInputGain(gain: number): void {
    this._engine.setInputGain(gain);
  }

  protected setMonitorEnabled(isEnabled: boolean): void {
    this._engine.setMonitorEnabled(isEnabled);
  }

  protected startAudio(): void {
    void this._engine.start();
  }
}
