export type CalibrationFailure =
  'no-input' | 'no-signal' | 'inconsistent' | 'cancelled' | 'input-lost';

export class CalibrationError extends Error {
  /* --- CONSTRUCTOR & LIFECYCLE HOOKS --- */

  constructor(public readonly reason: CalibrationFailure) {
    super(`Latency calibration failed: ${reason}`);
  }
}

export type ClickLatencyResult =
  | { latencyFrames: number }
  | { failure: Extract<CalibrationFailure, 'no-signal' | 'inconsistent'> };
