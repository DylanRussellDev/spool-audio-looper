import { Component, computed, inject } from '@angular/core';

import { AUDIO_ERROR_MESSAGES } from '@resources/constants/audio-error';
import { AudioEngine } from '@resources/services/audio-engine';

/**
 * The message line under the top bar: audio errors, the suspended-audio banner and the
 * built-in mic warning, each with its fix inline. Empty, it takes no space; the live
 * regions stay in the page so new messages are announced.
 */
@Component({
  imports: [],
  selector: 'app-alerts',
  styleUrl: './alerts.scss',
  templateUrl: './alerts.html',
})
export class Alerts {
  /* --- INJECTIONS --- */

  private readonly _engine = inject(AudioEngine);

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly canRetryInput = computed(
    () => this.isRunning() && !this._engine.isInputConnected(),
  );

  protected readonly errorMessage = computed(() => {
    const error = this._engine.error();
    return error ? AUDIO_ERROR_MESSAGES[error] : '';
  });

  protected readonly isBuiltInMicSelected = this._engine.isBuiltInMicSelected;
  protected readonly isRunning = computed(() => this._engine.status() === 'running');

  // While suspended the audio clock is frozen, so nothing can play until it resumes.
  protected readonly isSuspended = computed(() => this.isRunning() && this._engine.isSuspended());

  /* --- PROTECTED METHODS --- */

  protected resumeAudio(): void {
    void this._engine.resumeAudio();
  }

  protected retryInput(): void {
    void this._engine.reconnectInput();
  }
}
