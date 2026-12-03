import { TimeSignatureId } from '@resources/models/tempo';

export interface TimeSignature {
  timeSignatureId: TimeSignatureId;
  /**
   * Beats counted per bar, which is also what the BPM and the click count: quarter notes
   * in /4, dotted quarters in 6/8 and 12/8 (2 and 4), and eighth notes in 7/8.
   */
  beatsPerBar: number;
}

/** Tempo mode's settings, all saved in this browser. */
export interface TempoPreferences {
  isEnabled: boolean;
  bpm: number;
  timeSignatureId: TimeSignatureId;
  bars: number;
  isCountInEnabled: boolean;
  isClickEnabled: boolean;
  /** 0..1. */
  clickVolume: number;
}

/**
 * The bar grid of a loop recorded in tempo mode. The loop is exactly `bars` bars of
 * `barFrames` each, a whole number of frames, so bars never drift from the loop.
 */
export interface LoopGrid {
  bars: number;
  beatsPerBar: number;
  barFrames: number;
}

/** The count before a waiting take starts, for the loop ring and the footswitches. */
export interface CountIn {
  /** Tracks whose take starts at the end of this count. */
  trackIds: readonly number[];
  /** Beats left before the take starts: 4, 3, 2, 1 in 4/4. */
  beatsLeft: number;
}

/** Where the loop is now, as heard. */
export interface PlayheadState {
  /** 0..1 through the loop, or null while nothing plays (or before a count-in ends). */
  progress: number | null;
  /** 1-based bar and beat in tempo mode while the loop runs; otherwise null. */
  barNumber: number | null;
  beatNumber: number | null;
  countIn: CountIn | null;
}

/** A metronome started by the engine, so it can be stopped or left running. */
export interface MetronomeVoice {
  /** Identifies what was started, so an identical request leaves it running. */
  key: string;
  gain: GainNode;
  source: AudioBufferSourceNode;
}

/** A bar line on the loop ring, in the ring's 100 × 100 SVG units. */
export interface RingTick {
  bar: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
