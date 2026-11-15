import { TrackState, TrackTakeKind } from '@resources/models/track';

/** One record or overdub pass. Playback sums a track's layers. */
export interface Layer {
  layerId: number;
  /** One master length each; usually a single buffer. */
  buffers: readonly AudioBuffer[];
}

export interface Track {
  trackId: number;
  state: TrackState;
  layers: readonly Layer[];
  redoLayers: readonly Layer[];
  volume: number;
}

/** The shared loop every track locks to, measured in audio-context frames. */
export interface MasterLoop {
  /** Frame where a loop cycle started; all playback is phased against it. */
  anchorFrame: number;
  lengthFrames: number;
}

export interface TrackTake {
  takeId: number;
  kind: TrackTakeKind;
}

/**
 * An overdub in progress. It is recorded as a chain of segments that each end on a loop
 * boundary, so each finished segment can join playback straight away: what you played
 * on the last pass around the loop is heard on the next, and layers stack audibly.
 * When the pass ends, its segments are mixed into the single buffer of a new layer.
 */
export interface OverdubPass {
  layerId: number;
  /** The segment being recorded now. */
  takeId: number;
  segments: AudioBuffer[];
  isEnding: boolean;
  shouldUndoAfterCommit: boolean;
}
