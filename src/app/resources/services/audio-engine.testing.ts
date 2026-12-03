import { Provider, computed, signal } from '@angular/core';
import { Subject } from 'rxjs';

import {
  ControlledTake,
  InputDevice,
  InputLevel,
  RecordedTake,
  RecordingStarted,
  SegmentFades,
} from '@resources/interfaces/audio-engine';
import { DetectedNoise } from '@resources/interfaces/noise-gate';
import { LoopGrid } from '@resources/interfaces/tempo';
import { Layer, MasterLoop } from '@resources/interfaces/track';
import { AudioEngineStatus, TakeKind } from '@resources/models/audio-engine';
import { AudioErrorCode } from '@resources/models/audio-error';

import { AudioEngine } from './audio-engine';

/**
 * Signal-backed stand-in for AudioEngine; tests drive its state directly. Every take's
 * stopRecording returns one ControlledTake (repeat calls get the same one, as in the
 * real engine), collected in `takes`.
 */
export class FakeAudioEngine {
  /* --- STATE & COMPUTED VARIABLES --- */

  public readonly addLayerBuffers =
    vi.fn<(trackId: number, layerId: number, buffers: readonly AudioBuffer[]) => void>();

  public readonly areLoopsMuted = signal(false);
  public readonly calibrateLatency = vi.fn<() => Promise<number>>(async () => 0);
  public readonly cancelCalibration = vi.fn();
  public readonly cancelNoiseDetection = vi.fn();
  public readonly cancelRecording = vi.fn<(takeId: number) => void>();

  public readonly createLayerSegment = vi.fn<
    (take: RecordedTake, masterLoop: MasterLoop, fades: SegmentFades) => AudioBuffer
  >((_take, masterLoop) => FakeAudioEngine.createFakeAudioBuffer(masterLoop.lengthFrames));

  /** Audio clock position returned by getCurrentFrame; playback can start 1000 frames later. */
  public currentFrame = 0;

  public readonly detectNoise = vi.fn<() => Promise<DetectedNoise>>(async () => ({
    noiseDb: -70,
    thresholdDb: -64,
  }));

  public readonly error = signal<AudioErrorCode | null>(null);
  public readonly gateThresholdDb = signal<number | null>(null);
  public readonly getAudibleFrame = vi.fn(() => this.currentFrame);
  public readonly getCurrentFrame = vi.fn(() => this.currentFrame);
  public readonly getPlaybackStartFrame = vi.fn(() => this.currentFrame + 1000);
  public readonly getSampleRate = vi.fn(() => 48_000);
  public readonly inputDevices = signal<InputDevice[]>([]);
  public readonly inputGain = signal(1);
  public readonly inputInterrupted = new Subject<void>();

  public get inputInterrupted$() {
    return this.inputInterrupted.asObservable();
  }

  public readonly inputLevel = signal<InputLevel>({ peak: 0, rms: 0 });
  public readonly isBuiltInMicSelected = signal(false);
  public readonly isCalibrating = signal(false);
  public readonly isDetectingNoise = signal(false);
  public readonly isGateOpen = signal(true);
  public readonly isInputConnected = signal(true);
  public readonly isMeasuring = computed(() => this.isCalibrating() || this.isDetectingNoise());
  public readonly isMonitorEnabled = signal(true);
  public readonly isSuspended = signal(false);
  public readonly latencyOffsetMs = signal(0);

  public readonly mixBuffers = vi.fn<(buffers: readonly AudioBuffer[]) => AudioBuffer>((buffers) =>
    FakeAudioEngine.createFakeAudioBuffer(buffers[0]?.length ?? 0),
  );

  public readonly playTrack =
    vi.fn<
      (
        trackId: number,
        layers: readonly Layer[],
        masterLoop: MasterLoop,
        startFrame?: number,
      ) => void
    >();

  public readonly reconnectInput = vi.fn(async () => undefined);
  public readonly recordingStarted = new Subject<RecordingStarted>();

  public get recordingStarted$() {
    return this.recordingStarted.asObservable();
  }

  public readonly removeLayer = vi.fn<(trackId: number, layerId: number) => void>();

  public readonly replaceLayerBuffers =
    vi.fn<(trackId: number, layerId: number, buffers: readonly AudioBuffer[]) => void>();

  public readonly reportedOutputLatencyMs = signal<number | null>(null);
  public readonly resumeAudio = vi.fn(async () => undefined);
  public readonly selectDevice = vi.fn<(deviceId: string) => Promise<void>>(async () => undefined);
  public readonly selectedDeviceId = signal('');
  public readonly setClickVolume = vi.fn<(volume: number) => void>();
  public readonly setGateThreshold = vi.fn<(decibels: number | null) => void>();
  public readonly setInputGain = vi.fn();
  public readonly setLatencyOffset = vi.fn<(milliseconds: number) => void>();
  public readonly setLoopsMuted = vi.fn((isMuted: boolean) => this.areLoopsMuted.set(isMuted));
  public readonly setMonitorEnabled = vi.fn();
  public readonly setTrackVolume = vi.fn<(trackId: number, volume: number) => void>();
  public readonly start = vi.fn(async () => undefined);

  public readonly startMetronome =
    vi.fn<
      (masterLoop: MasterLoop, grid: LoopGrid, fromFrame?: number, untilFrame?: number) => void
    >();

  public readonly startRecording = vi.fn<(startFrame?: number, kind?: TakeKind) => number>(
    () => ++this._lastTakeId,
  );

  public readonly status = signal<AudioEngineStatus>('running');

  public readonly stopMetronome = vi.fn();

  public readonly stopRecording = vi.fn<
    (takeId: number, stopFrame?: number) => Promise<RecordedTake>
  >((takeId) => {
    let take = this.takes.find((existing) => existing.takeId === takeId);
    if (!take) {
      take = FakeAudioEngine.createControlledTake(takeId);
      this.takes.push(take);
    }
    return take.promise;
  });

  public readonly stopTrack = vi.fn<(trackId: number) => void>();
  public readonly takes: ControlledTake[] = [];

  private _lastTakeId = 0;

  /* --- PUBLIC METHODS --- */

  public static createControlledTake(takeId: number): ControlledTake {
    let resolve: (take: RecordedTake) => void = () => undefined;
    let reject: (error: Error) => void = () => undefined;
    const promise = new Promise<RecordedTake>((resolvePromise, rejectPromise) => {
      resolve = resolvePromise;
      reject = rejectPromise;
    });
    // Rejections a test never awaits shouldn't surface as unhandled.
    promise.catch(() => undefined);
    return { takeId, promise, resolve, reject };
  }

  public static createFakeAudioBuffer(lengthFrames: number): AudioBuffer {
    return { length: lengthFrames } as AudioBuffer;
  }

  /** Provides this fake in place of AudioEngine. */
  public static createProvider(engine: FakeAudioEngine): Provider {
    return { provide: AudioEngine, useValue: engine };
  }

  /** The take most recently started. */
  public getLastTake(): ControlledTake {
    const takeId = this._lastTakeId;
    return (
      this.takes.find((take) => take.takeId === takeId) ??
      FakeAudioEngine.createControlledTake(takeId)
    );
  }
}
