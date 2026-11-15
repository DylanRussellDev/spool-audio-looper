export const RECORDER_PROCESSOR_URL = 'worklets/recorder-processor.js';
export const RECORDER_PROCESSOR_NAME = 'recorder-processor';
export const RECORDER_CHUNK_FRAMES = 16_384;
// How far back the worklet keeps input, so a start frame that is slightly in the past
// when its message arrives can still be recorded exactly.
export const RECORDER_HISTORY_SECONDS = 1;
export const LEVEL_UPDATES_PER_SECOND = 30;
// Playback is scheduled slightly in the future so the audio thread receives the
// schedule before it is due, and every source starts on exactly the frame we asked for.
export const PLAYBACK_LOOKAHEAD_SECONDS = 0.02;
// Starting or stopping audio mid-waveform would click, so playback and overdub edges
// fade over a few milliseconds: too short to hear as a fade.
export const FADE_SECONDS = 0.004;
// Recording runs this much past the loop end; that tail is crossfaded into the loop's
// start so the jump from the last sample back to the first is smooth.
export const LOOP_CROSSFADE_SECONDS = 0.005;
// Gain changes glide over ~10 ms instead of jumping, which avoids clicks and zipper noise.
export const GAIN_TIME_CONSTANT_SECONDS = 0.01;
// Browsers don't expose a device's type, so the built-in mic is guessed from its label.
export const BUILT_IN_MIC_PATTERN = /built-in|internal|microphone array|realtek|webcam|camera/i;
export const DEFAULT_INPUT_GAIN = 1;
export const MAX_LATENCY_OFFSET_MS = 500;
// Leaves time to schedule the first calibration click before it is due.
export const CALIBRATION_LEAD_IN_SECONDS = 0.1;
// Noise gate timing, fixed at values that suit guitar: it opens fast enough to keep the
// pick attack, holds through short dips, and fades out slowly enough to keep a note's tail.
export const GATE_ATTACK_SECONDS = 0.001;
export const GATE_HOLD_SECONDS = 0.05;
export const GATE_RELEASE_SECONDS = 0.1;
// Noise detection starts listening after this, once muted loops have died away (including
// any still on their way through the speakers and back into a mic).
export const NOISE_DETECTION_LEAD_IN_SECONDS = 0.25;
