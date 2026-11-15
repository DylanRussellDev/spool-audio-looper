import { TrackState } from '@resources/models/track';

export const HOLD_DURATION_MS = 1000;
export const DOUBLE_TAP_WINDOW_MS = 350;

export const TRACK_STATE_LABELS: Record<TrackState, string> = {
  empty: 'Empty',
  armed: 'Waiting',
  recording: 'Recording',
  playing: 'Playing',
  overdubbing: 'Overdubbing',
  stopped: 'Stopped',
};

// States whose loop you would hear, so mute all changes how they look.
export const AUDIBLE_STATES: ReadonlySet<TrackState> = new Set(['playing', 'overdubbing']);
