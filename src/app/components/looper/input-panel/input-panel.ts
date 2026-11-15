import { Component, computed, inject, signal, viewChild } from '@angular/core';

import { LevelMeter } from '@components/shared/level-meter/level-meter';
import { ToggleSwitch } from '@components/shared/toggle-switch/toggle-switch';
import { MAX_LATENCY_OFFSET_MS } from '@resources/constants/audio-engine';
import { AUDIO_ERROR_MESSAGES } from '@resources/constants/audio-error';
import { CALIBRATING_MESSAGE } from '@resources/constants/input-panel';
import { CALIBRATION_FAILURE_MESSAGES } from '@resources/constants/latency-calibration';
import { StatusMessage } from '@resources/interfaces/input-panel';
import { CalibrationError } from '@resources/models/latency-calibration';
import { AudioEngine } from '@resources/services/audio-engine';
import { Decibels } from '@resources/services/decibels';
import { InputPanelLayout } from '@resources/services/input-panel-layout';
import { LooperStore } from '@resources/services/looper-store';
import { MeterLevel } from '@resources/services/meter-level';

import { NoiseGate } from '../noise-gate/noise-gate';

@Component({
  imports: [LevelMeter, NoiseGate, ToggleSwitch],
  selector: 'app-input-panel',
  styleUrl: './input-panel.scss',
  templateUrl: './input-panel.html',
  host: {
    '(document:keydown.escape)': 'cancelCalibration()',
  },
})
export class InputPanel {
  /* --- INJECTIONS --- */

  private readonly _decibels = inject(Decibels);
  private readonly _engine = inject(AudioEngine);
  private readonly _layout = inject(InputPanelLayout);
  private readonly _meterLevel = inject(MeterLevel);
  private readonly _store = inject(LooperStore);

  /* --- QUERIES --- */

  // viewChild can't be an ES private field.
  protected readonly noiseGate = viewChild.required(NoiseGate);

  /* --- STATE & COMPUTED VARIABLES --- */

  // Calibration would record the clicks into a take, so it waits for recording to finish.
  protected readonly calibrationBlockedReason = computed(() => {
    if (!this.isRunning() || this._engine.isMeasuring()) {
      return '';
    }
    if (!this._engine.isInputConnected()) {
      return 'Connect an input to calibrate.';
    }
    return this._store.isAnyTrackCapturing() ? 'Finish recording to calibrate.' : '';
  });

  protected readonly calibrationButtonLabel = computed(() =>
    this.isCalibrating() ? 'Cancel calibration' : 'Calibrate',
  );

  protected readonly calibrationMessage = signal('');

  protected readonly canCalibrate = computed(
    () =>
      this.isRunning() &&
      !this._engine.isSuspended() &&
      !this._engine.isDetectingNoise() &&
      (this.isCalibrating() || this.calibrationBlockedReason() === ''),
  );

  protected readonly canRetryInput = computed(
    () => this.isRunning() && !this._engine.isInputConnected(),
  );

  protected readonly errorMessage = computed(() => {
    const error = this._engine.error();
    return error ? AUDIO_ERROR_MESSAGES[error] : '';
  });

  protected readonly gainPercent = computed(() => Math.round(this.inputGain() * 100));

  // The meter reads after the input gain, so the threshold is shown there too.
  protected readonly gateMarker = computed(() => {
    const decibels = this._engine.gateThresholdDb();
    return decibels === null
      ? null
      : this._meterLevel.toMeterLevel(this._decibels.fromDecibels(decibels) * this.inputGain());
  });

  protected readonly inputDevices = this._engine.inputDevices;
  protected readonly inputGain = this._engine.inputGain;
  protected readonly isBuiltInMicSelected = this._engine.isBuiltInMicSelected;
  protected readonly isCalibrating = this._engine.isCalibrating;
  protected readonly isCalibrationFailed = signal(false);
  protected readonly isCollapsed = this._layout.isCollapsed;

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
  protected readonly latencyOffsetMs = this._engine.latencyOffsetMs;
  protected readonly maxLatencyOffsetMs = MAX_LATENCY_OFFSET_MS;

  protected readonly measurementMessages = computed(() => {
    const noiseGate = this.noiseGate();
    const messages: StatusMessage[] = [
      { text: this.calibrationMessage(), isError: this.isCalibrationFailed() },
      { text: noiseGate.detectionMessage(), isError: noiseGate.isDetectionFailed() },
    ];
    return messages.filter((message) => message.text !== '');
  });

  protected readonly meterLevel = computed(() =>
    this._meterLevel.toMeterLevel(this._engine.inputLevel().peak),
  );

  protected readonly reportedOutputLatencyMs = this._engine.reportedOutputLatencyMs;
  protected readonly selectedDeviceId = this._engine.selectedDeviceId;

  /* --- PROTECTED METHODS --- */

  protected cancelCalibration(): void {
    this._engine.cancelCalibration();
  }

  protected retryInput(): void {
    void this._engine.reconnectInput();
  }

  protected selectDevice(deviceId: string): void {
    void this._engine.selectDevice(deviceId);
  }

  protected setInputGain(gain: number): void {
    this._engine.setInputGain(gain);
  }

  protected setLatencyOffset(milliseconds: number): void {
    this._engine.setLatencyOffset(milliseconds);
  }

  protected setMonitorEnabled(isEnabled: boolean): void {
    this._engine.setMonitorEnabled(isEnabled);
  }

  /** One button both starts and cancels, so keyboard focus stays put. */
  protected toggleCalibration(): void {
    if (this.isCalibrating()) {
      this.cancelCalibration();
    } else {
      void this._calibrate();
    }
  }

  protected toggleCollapsed(): void {
    this._layout.toggle();
  }

  /* --- PRIVATE METHODS --- */

  private async _calibrate(): Promise<void> {
    this.isCalibrationFailed.set(false);
    this.calibrationMessage.set(CALIBRATING_MESSAGE);
    try {
      const latencyMs = await this._engine.calibrateLatency();
      this.calibrationMessage.set(`Measured ${latencyMs} ms round trip and applied it.`);
    } catch (error) {
      this.isCalibrationFailed.set(true);
      this.calibrationMessage.set(
        error instanceof CalibrationError
          ? CALIBRATION_FAILURE_MESSAGES[error.reason]
          : 'Calibration could not run. Try again.',
      );
    }
  }
}
