import { TestBed } from '@angular/core/testing';

import { AudioErrors } from './audio-errors';

describe('AudioErrors', () => {
  let audioErrors: AudioErrors;

  beforeEach(() => {
    audioErrors = TestBed.inject(AudioErrors);
  });

  it('maps a blocked permission', () => {
    expect(audioErrors.toAudioErrorCode(new DOMException('denied', 'NotAllowedError'))).toBe(
      'permission-denied',
    );
  });

  it('maps a missing device', () => {
    expect(audioErrors.toAudioErrorCode(new DOMException('missing', 'NotFoundError'))).toBe(
      'no-input-device',
    );
    expect(audioErrors.toAudioErrorCode(new DOMException('gone', 'OverconstrainedError'))).toBe(
      'no-input-device',
    );
  });

  it('treats anything else as an unavailable device', () => {
    expect(audioErrors.toAudioErrorCode(new DOMException('busy', 'NotReadableError'))).toBe(
      'device-unavailable',
    );
    expect(audioErrors.toAudioErrorCode(new Error('unknown'))).toBe('device-unavailable');
  });
});
