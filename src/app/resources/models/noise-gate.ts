import { DetectedNoise } from '@resources/interfaces/noise-gate';

export type NoiseDetectionFailure = 'no-input' | 'too-loud' | 'cancelled' | 'input-lost';

export class NoiseDetectionError extends Error {
  /* --- CONSTRUCTOR & LIFECYCLE HOOKS --- */

  constructor(public readonly reason: NoiseDetectionFailure) {
    super(`Noise detection failed: ${reason}`);
  }
}

export type NoiseThresholdResult =
  DetectedNoise | { failure: Extract<NoiseDetectionFailure, 'too-loud'> };
