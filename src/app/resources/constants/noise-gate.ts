import { NoiseDetectionFailure } from '@resources/models/noise-gate';

export const GATE_MIN_THRESHOLD_DB = -80;
export const GATE_MAX_THRESHOLD_DB = -20;
// Detection sets the threshold this far above the loudest noise it heard. Keep it larger
// than the worklet's 3 dB hysteresis, or the noise alone would hold an open gate open.
export const NOISE_MARGIN_DB = 6;
// Louder than this isn't background noise: the player was probably playing.
export const MAX_NOISE_DB = -20;
export const NOISE_DETECTION_SECONDS = 2;

export const NOISE_DETECTION_FAILURE_MESSAGES: Record<NoiseDetectionFailure, string> = {
  'no-input': 'Connect an input to detect noise.',
  'too-loud':
    'That was too loud to be background noise. Stop playing, mute your strings and try again. The gate was not changed.',
  cancelled: 'Noise detection cancelled. The gate was not changed.',
  'input-lost': 'The input was lost, so noise detection stopped. The gate was not changed.',
};

// The slider's lowest position, one step below the quietest threshold, turns the gate off.
export const OFF_POSITION = GATE_MIN_THRESHOLD_DB - 1;
export const DETECTING_MESSAGE = 'Listening to the noise… stay quiet.';
