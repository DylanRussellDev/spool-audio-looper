import { MeasurementAbortReason, TakeKind } from '@resources/models/audio-engine';
import { MasterLoop } from './track';

/** A stopRecording result the test resolves or rejects by hand. */
export interface ControlledTake {
  takeId: number;
  promise: Promise<RecordedTake>;
  resolve: (take: RecordedTake) => void;
  reject: (error: Error) => void;
}

export interface InputDevice {
  deviceId: string;
  label: string;
}

export interface InputLevel {
  peak: number;
  rms: number;
}

export interface RecordedTake {
  buffer: AudioBuffer;
  /** Loop-timeline frame of the first sample (latency compensation already removed). */
  startFrame: number;
}

export interface RecordingStarted {
  takeId: number;
  startFrame: number;
}

export interface SegmentFades {
  fadeIn: boolean;
  fadeOut: boolean;
}

/**
 * Latency calibration or noise detection: records the input while loops and monitor are
 * muted and the gate is bypassed. Only one runs at a time.
 */
export interface Measurement {
  takeId: number;
  abortReason: MeasurementAbortReason | undefined;
  /** Releases anything the measurement started, e.g. the calibration clicks. */
  cleanUp: () => void;
}

export interface AudioGraph {
  context: AudioContext;
  inputGain: GainNode;
  monitorGain: GainNode;
  loopBus: GainNode;
  /** The metronome's own output, at the click volume. */
  clickBus: GainNode;
  recorder: AudioWorkletNode;
}

export interface InputConnection {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
}

/** Sources started together, behind one gain node so they can fade and stop together. */
export interface PlaybackPart {
  gain: GainNode;
  sources: AudioBufferSourceNode[];
}

/**
 * One start of a track. Layers can gain parts while it plays (overdub segments, redo),
 * so each layer is a list of parts.
 */
export interface PlaybackVoice {
  fade: GainNode;
  masterLoop: MasterLoop;
  layerIdToParts: Map<number, PlaybackPart[]>;
}

export interface TrackPlayback {
  gain: GainNode;
  voice: PlaybackVoice | undefined;
}

export interface PendingTake {
  /** Loop-timeline frame the take ends on. */
  stopFrame: number;
  resolve: (take: RecordedTake) => void;
  reject: (error: Error) => void;
}

export interface Take {
  kind: TakeKind;
  /** Fixed when the take starts, so changing the setting mid-take can't split it. */
  latencyFrames: number;
  chunks: Float32Array[];
  pending: PendingTake | undefined;
  promise: Promise<RecordedTake> | undefined;
}
