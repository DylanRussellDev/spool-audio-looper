import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';

import { InfoTip } from '@components/shared/info-tip/info-tip';
import { MAX_LATENCY_OFFSET_MS } from '@resources/constants/audio-engine';
import { CALIBRATION_FAILURE_MESSAGES } from '@resources/constants/latency-calibration';
import { CALIBRATING_MESSAGE } from '@resources/constants/setup-dialog';
import { CalibrationError } from '@resources/models/latency-calibration';
import { AudioEngine } from '@resources/services/audio-engine';
import { LooperStore } from '@resources/services/looper-store';

import { NoiseGate } from '../noise-gate/noise-gate';

/**
 * The settings you set once and rarely touch: noise gate and latency, in a native modal
 * dialog. Measurements only run while it's open: Esc cancels a running one first, and
 * closing the dialog cancels whatever is left.
 */
@Component({
  imports: [InfoTip, NoiseGate],
  selector: 'app-setup-dialog',
  styleUrl: './setup-dialog.scss',
  templateUrl: './setup-dialog.html',
})
export class SetupDialog {
  /* --- INJECTIONS --- */

  private readonly _engine = inject(AudioEngine);
  private readonly _store = inject(LooperStore);

  /* --- QUERIES --- */

  private readonly _dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /* --- STATE & COMPUTED VARIABLES --- */

  public get isOpen() {
    return this._isOpen.asReadonly();
  }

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

  protected readonly isCalibrating = this._engine.isCalibrating;
  protected readonly isCalibrationFailed = signal(false);
  protected readonly isRunning = computed(() => this._engine.status() === 'running');
  protected readonly latencyOffsetMs = this._engine.latencyOffsetMs;
  protected readonly maxLatencyOffsetMs = MAX_LATENCY_OFFSET_MS;
  protected readonly reportedOutputLatencyMs = this._engine.reportedOutputLatencyMs;

  private readonly _isOpen = signal(false);

  /* --- PUBLIC METHODS --- */

  public close(): void {
    this._dialog().nativeElement.close();
  }

  public open(): void {
    const dialog = this._dialog().nativeElement;
    if (!dialog.open) {
      dialog.showModal();
      this._isOpen.set(true);
    }
  }

  public toggle(): void {
    // The dialog's own state, not `_isOpen`: the close event that updates `_isOpen` fires a
    // moment after Esc closes the dialog, so a quick I would otherwise read it as still open.
    if (this._dialog().nativeElement.open) {
      this.close();
    } else {
      this.open();
    }
  }

  /* --- PROTECTED METHODS --- */

  /** Esc: cancels a running measurement and keeps the dialog open; otherwise it closes. */
  protected handleCancel(event: Event): void {
    if (this._engine.isMeasuring()) {
      event.preventDefault();
      this._cancelMeasurements();
    }
  }

  protected handleClose(): void {
    this._isOpen.set(false);
    this._cancelMeasurements();
  }

  protected setLatencyOffset(milliseconds: number): void {
    this._engine.setLatencyOffset(milliseconds);
  }

  /** One button both starts and cancels, so keyboard focus stays put. */
  protected toggleCalibration(): void {
    if (this.isCalibrating()) {
      this._engine.cancelCalibration();
    } else {
      void this._calibrate();
    }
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

  private _cancelMeasurements(): void {
    this._engine.cancelCalibration();
    this._engine.cancelNoiseDetection();
  }
}
