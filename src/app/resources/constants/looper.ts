import { TrackState } from '@resources/models/track';

export const TRACK_COUNT = 4;
export const DEFAULT_TRACK_VOLUME = 1;

// States in which a track is audible or about to be, so new takes and restarts must wait
// for a loop boundary to stay in time with it.
export const ACTIVE_STATES: ReadonlySet<TrackState> = new Set([
  'armed',
  'recording',
  'playing',
  'overdubbing',
]);

// States in which input is being (or about to be) captured.
export const CAPTURING_STATES: ReadonlySet<TrackState> = new Set([
  'armed',
  'recording',
  'overdubbing',
]);

export const NO_INPUT_NOTICE =
  'No input is connected, so nothing can be recorded. Choose an input above.';
export const LOOPS_MUTED_NOTICE =
  'Loops muted. They keep running, so unmuting brings them back in time.';
export const LOOPS_UNMUTED_NOTICE = 'Loops unmuted.';
export const RECORDING_DISCARDED_NOTICE =
  'The input changed during recording, so that take was discarded. Your other loops kept playing.';
