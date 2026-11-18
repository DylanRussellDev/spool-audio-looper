import { Component, computed, inject, signal } from '@angular/core';

import { InfoTip } from '@components/shared/info-tip/info-tip';
import {
  DETECTING_MESSAGE,
  GATE_MAX_THRESHOLD_DB,
  NOISE_DETECTION_FAILURE_MESSAGES,
  NOISE_DETECTION_SECONDS,
  OFF_POSITION,
} from '@resources/constants/noise-gate';
import { NoiseDetectionError } from '@resources/models/noise-gate';
import { AudioEngine } from '@resources/services/audio-engine';
import { Decibels } from '@resources/services/decibels';
import { LooperStore } from '@resources/services/looper-store';

/** The gate threshold slider and Detect noise. Esc is handled by the Setup dialog. */
@Component({
  imports: [InfoTip],
  selector: 'app-noise-gate',
  styleUrl: './noise-gate.scss',
  templateUrl: './noise-gate.html',
})
export class NoiseGate {
  /* --- INJECTIONS --- */

  private readonly _decibels = inject(Decibels);
  private readonly _engine = inject(AudioEngine);
  private readonly _store = inject(LooperStore);

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly canDetect = computed(
    () =>
      this.isRunning() &&
      !this._engine.isSuspended() &&
      !this._engine.isCalibrating() &&
      (this.isDetecting() || this.detectionBlockedReason() === ''),
  );

  protected readonly detectButtonLabel = computed(() =>
    this.isDetecting() ? 'Cancel detection' : 'Detect noise',
  );

  // Detection records the input, so like calibration it waits for recording to finish.
  protected readonly detectionBlockedReason = computed(() => {
    if (!this.isRunning() || this._engine.isMeasuring()) {
      return '';
    }
    if (!this._engine.isInputConnected()) {
      return 'Connect an input to detect noise.';
    }
    if (this._engine.inputGain() === 0) {
      return 'Turn up the input gain to detect noise.';
    }
    return this._store.isAnyTrackCapturing() ? 'Finish recording to detect noise.' : '';
  });

  protected readonly detectionMessage = signal('');
  protected readonly detectionSeconds = NOISE_DETECTION_SECONDS;
  protected readonly isDetecting = this._engine.isDetectingNoise;
  protected readonly isDetectionFailed = signal(false);
  protected readonly isRunning = computed(() => this._engine.status() === 'running');

  protected readonly isSliderDisabled = computed(
    () => !this.isRunning() || this._engine.isMeasuring(),
  );

  protected readonly maxThresholdDb = GATE_MAX_THRESHOLD_DB;
  protected readonly offPosition = OFF_POSITION;

  protected readonly sliderPosition = computed(
    () => this._engine.gateThresholdDb() ?? OFF_POSITION,
  );

  protected readonly thresholdLabel = computed(() => {
    const decibels = this._engine.gateThresholdDb();
    return decibels === null ? 'Off' : this._decibels.formatDecibels(decibels);
  });

  /* --- PROTECTED METHODS --- */

  protected cancelDetection(): void {
    this._engine.cancelNoiseDetection();
  }

  protected setThreshold(position: number): void {
    this._engine.setGateThreshold(position <= OFF_POSITION ? null : position);
  }

  /** One button both starts and cancels, so keyboard focus stays put. */
  protected toggleDetection(): void {
    if (this.isDetecting()) {
      this.cancelDetection();
    } else {
      void this._detect();
    }
  }

  /* --- PRIVATE METHODS --- */

  private async _detect(): Promise<void> {
    this.isDetectionFailed.set(false);
    this.detectionMessage.set(DETECTING_MESSAGE);
    try {
      const { noiseDb, thresholdDb } = await this._engine.detectNoise();
      const threshold = this._decibels.formatDecibels(thresholdDb);
      this.detectionMessage.set(
        noiseDb === null
          ? `No noise heard, so the gate is set to ${threshold}.`
          : `Noise peaked at ${this._decibels.formatDecibels(noiseDb)}, so the gate is set to ${threshold}.`,
      );
    } catch (error) {
      this.isDetectionFailed.set(true);
      this.detectionMessage.set(
        error instanceof NoiseDetectionError
          ? NOISE_DETECTION_FAILURE_MESSAGES[error.reason]
          : 'Noise detection could not run. Try again.',
      );
    }
  }
}
