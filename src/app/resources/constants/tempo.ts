import { PlayheadState, TempoPreferences, TimeSignature } from '@resources/interfaces/tempo';
import { TimeSignatureId } from '@resources/models/tempo';

export const TEMPO_STORAGE_KEY = 'looper.tempo';

export const MIN_BPM = 40;
export const MAX_BPM = 240;
export const MIN_BARS = 1;
export const MAX_BARS = 32;

// Listed in the time signature dropdown in this order.
export const TIME_SIGNATURES: Readonly<Record<TimeSignatureId, TimeSignature>> = {
  '2/4': { timeSignatureId: '2/4', beatsPerBar: 2 },
  '3/4': { timeSignatureId: '3/4', beatsPerBar: 3 },
  '4/4': { timeSignatureId: '4/4', beatsPerBar: 4 },
  '5/4': { timeSignatureId: '5/4', beatsPerBar: 5 },
  // Compound time is felt in dotted quarters: two beats of three eighths each.
  '6/8': { timeSignatureId: '6/8', beatsPerBar: 2 },
  // Uneven, so it's counted in eighth notes.
  '7/8': { timeSignatureId: '7/8', beatsPerBar: 7 },
  '12/8': { timeSignatureId: '12/8', beatsPerBar: 4 },
};

export const TIME_SIGNATURE_IDS = Object.keys(TIME_SIGNATURES) as readonly TimeSignatureId[];

export const DEFAULT_TEMPO_PREFERENCES: Readonly<TempoPreferences> = {
  isEnabled: false,
  bpm: 120,
  timeSignatureId: '4/4',
  bars: 4,
  isCountInEnabled: true,
  isClickEnabled: false,
  clickVolume: 0.7,
};

export const EMPTY_PLAYHEAD: Readonly<PlayheadState> = {
  progress: null,
  barNumber: null,
  beatNumber: null,
  countIn: null,
};

// The click: a short sine burst that dies away quickly, higher and louder on beat 1.
export const CLICK_SECONDS = 0.03;
export const CLICK_DECAY_SECONDS = 0.006;
export const ACCENT_CLICK_HZ = 1760;
export const BEAT_CLICK_HZ = 1320;
export const ACCENT_CLICK_LEVEL = 0.9;
export const BEAT_CLICK_LEVEL = 0.55;

export const TEMPO_LOCKED_NOTE = 'Clear every track to change the tempo, time signature or bars.';

// They define the loop, so they can't change while any track holds audio.
export const LOCKED_TEMPO_SETTINGS: readonly (keyof TempoPreferences)[] = [
  'isEnabled',
  'bpm',
  'timeSignatureId',
  'bars',
];

export const CLICK_ON_NOTICE = 'Click on.';
export const CLICK_OFF_NOTICE = 'Click off.';

// Bar ticks on the loop ring (r = 42, stroke 9): they cross the whole stroke.
export const RING_TICK_INNER_RADIUS = 36;
export const RING_TICK_OUTER_RADIUS = 48;
