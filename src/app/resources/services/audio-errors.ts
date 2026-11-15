import { Service } from '@angular/core';

import { AudioErrorCode } from '@resources/models/audio-error';

/** Turns audio failures into the error codes the UI explains. */
@Service()
export class AudioErrors {
  /* --- PUBLIC METHODS --- */

  /** Maps a getUserMedia rejection to a user-facing error code. */
  public toAudioErrorCode(error: unknown): AudioErrorCode {
    if (error instanceof DOMException) {
      switch (error.name) {
        case 'NotAllowedError':
        case 'SecurityError':
          return 'permission-denied';
        case 'NotFoundError':
        case 'OverconstrainedError':
          return 'no-input-device';
      }
    }
    return 'device-unavailable';
  }
}
