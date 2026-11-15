import { CalibrationFailure } from '@resources/models/latency-calibration';

export const CALIBRATION_CLICK_COUNT = 6;
export const CALIBRATION_CLICK_SPACING_SECONDS = 0.6;
// A click must agree with the median this closely to count.
export const AGREEMENT_SECONDS = 0.002;
// At least this many clicks must agree, so a stray noise can't produce a value.
export const MIN_AGREEING_CLICKS = 4;
// Quieter than this (about -40 dBFS) counts as not heard.
export const MIN_CLICK_PEAK = 0.01;
// The click must stand this far above the window's average level, or it is just noise.
export const MIN_PEAK_TO_AVERAGE = 8;
// The onset is where the signal first reaches this fraction of the click's peak.
export const ONSET_FRACTION = 0.3;

export const CLICK_SECONDS = 0.01;
export const CLICK_FREQUENCY_HZ = 2000;
export const CLICK_DECAY_SECONDS = 0.002;
export const CLICK_AMPLITUDE = 0.5;

export const CALIBRATION_FAILURE_MESSAGES: Record<CalibrationFailure, string> = {
  'no-input': 'Connect an input before calibrating.',
  'no-signal':
    "The test clicks weren't heard on the input. Connect your interface's output to its input with a cable, or turn your speakers up near the mic, then try again. With headphones, set the value by hand instead.",
  inconsistent:
    'The measurements disagreed, probably because of background noise. Mute the strings, keep the room quiet, and try again.',
  cancelled: 'Calibration cancelled. The latency setting was not changed.',
  'input-lost': 'The input was lost during calibration. The latency setting was not changed.',
};
