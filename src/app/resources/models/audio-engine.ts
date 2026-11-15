import { CalibrationFailure } from './latency-calibration';

export type AudioEngineStatus = 'idle' | 'starting' | 'running';

/**
 * 'loop': a whole loop (the first take, or one boundary-to-boundary cycle). Its loop
 * point is crossfaded.
 * 'segment': part of an overdub pass. Raw audio; passes are stitched from segments.
 */
export type TakeKind = 'loop' | 'segment';

export type MeasurementAbortReason = Extract<CalibrationFailure, 'cancelled' | 'input-lost'>;
