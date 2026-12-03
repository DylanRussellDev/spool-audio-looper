import { DOCUMENT, OnDestroy, Service, computed, inject, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';

import {
  BUILT_IN_MIC_PATTERN,
  CALIBRATION_LEAD_IN_SECONDS,
  DEFAULT_INPUT_GAIN,
  FADE_SECONDS,
  GAIN_TIME_CONSTANT_SECONDS,
  GATE_ATTACK_SECONDS,
  GATE_HOLD_SECONDS,
  GATE_RELEASE_SECONDS,
  LEVEL_UPDATES_PER_SECOND,
  LOOP_CROSSFADE_SECONDS,
  MAX_LATENCY_OFFSET_MS,
  NOISE_DETECTION_LEAD_IN_SECONDS,
  PLAYBACK_LOOKAHEAD_SECONDS,
  RECORDER_CHUNK_FRAMES,
  RECORDER_HISTORY_SECONDS,
  RECORDER_PROCESSOR_NAME,
  RECORDER_PROCESSOR_URL,
} from '@resources/constants/audio-engine';
import {
  CALIBRATION_CLICK_COUNT,
  CALIBRATION_CLICK_SPACING_SECONDS,
} from '@resources/constants/latency-calibration';
import { NOISE_DETECTION_SECONDS } from '@resources/constants/noise-gate';
import {
  AudioGraph,
  InputConnection,
  InputDevice,
  InputLevel,
  Measurement,
  PlaybackPart,
  PlaybackVoice,
  RecordedTake,
  RecordingStarted,
  SegmentFades,
  Take,
  TrackPlayback,
} from '@resources/interfaces/audio-engine';
import { DetectedNoise } from '@resources/interfaces/noise-gate';
import { RecorderOptions } from '@resources/interfaces/recorder-messages';
import { LoopGrid, MetronomeVoice } from '@resources/interfaces/tempo';
import { Layer, MasterLoop } from '@resources/interfaces/track';
import {
  AudioEngineStatus,
  MeasurementAbortReason,
  TakeKind,
} from '@resources/models/audio-engine';
import { AudioErrorCode } from '@resources/models/audio-error';
import { CalibrationError } from '@resources/models/latency-calibration';
import { NoiseDetectionError } from '@resources/models/noise-gate';
import { RecorderCommand, RecorderEvent } from '@resources/models/recorder-messages';

import { AudioErrors } from './audio-errors';
import { Decibels } from './decibels';
import { LatencyCalibration } from './latency-calibration';
import { LoopTiming } from './loop-timing';
import { MetronomeClicks } from './metronome-clicks';

/**
 * Owns everything Web Audio: the AudioContext, the recorder worklet, input routing and
 * loop playback. It knows nothing about looper rules; LooperStore drives it.
 *
 * Signal flow:
 *   mic/interface -> source -> inputGain -> recorder worklet -> monitorGain -> speakers
 *   (the worklet meters the input, gates it, records the gated audio and outputs it)
 *   loop buffers -> part gain -> voice fade -> track volume -> loopBus -> speakers
 *   metronome bar -> voice gain -> clickBus -> speakers (never recorded; Mute all skips it)
 */
@Service()
export class AudioEngine implements OnDestroy {
  /* --- INJECTIONS --- */

  private readonly _audioErrors = inject(AudioErrors);
  private readonly _decibels = inject(Decibels);
  private readonly _document = inject(DOCUMENT);
  private readonly _latencyCalibration = inject(LatencyCalibration);
  private readonly _loopTiming = inject(LoopTiming);
  private readonly _metronomeClicks = inject(MetronomeClicks);

  /* --- STATE & COMPUTED VARIABLES --- */

  /** Loop playback is silenced but keeps running, so unmuting comes back in time. */
  public get areLoopsMuted() {
    return this._areLoopsMuted.asReadonly();
  }

  public get error() {
    return this._error.asReadonly();
  }

  /** Noise gate threshold in dBFS, before the input gain; null when the gate is off. */
  public get gateThresholdDb() {
    return this._gateThresholdDb.asReadonly();
  }

  public get inputDevices() {
    return this._inputDevices.asReadonly();
  }

  public get inputGain() {
    return this._inputGain.asReadonly();
  }

  /** Emits when the input source changes or disappears, so in-progress takes can be discarded. */
  public get inputInterrupted$(): Observable<void> {
    return this._inputInterrupted.asObservable();
  }

  public get inputLevel() {
    return this._inputLevel.asReadonly();
  }

  public readonly isBuiltInMicSelected = computed(() => {
    const device = this._inputDevices().find(
      (inputDevice) => inputDevice.deviceId === this._selectedDeviceId(),
    );
    return device !== undefined && BUILT_IN_MIC_PATTERN.test(device.label);
  });

  public get isCalibrating() {
    return this._isCalibrating.asReadonly();
  }

  public get isDetectingNoise() {
    return this._isDetectingNoise.asReadonly();
  }

  /** Whether the gate let anything through lately; always true while it is off. */
  public get isGateOpen() {
    return this._isGateOpen.asReadonly();
  }

  public get isInputConnected() {
    return this._isInputConnected.asReadonly();
  }

  /** Calibrating or detecting noise: loops are muted and the input is being measured. */
  public readonly isMeasuring = computed(() => this._isCalibrating() || this._isDetectingNoise());

  public get isMonitorEnabled() {
    return this._isMonitorEnabled.asReadonly();
  }

  /** The browser or OS paused audio (e.g. the output device changed); the clock is stopped. */
  public get isSuspended() {
    return this._isSuspended.asReadonly();
  }

  public get latencyOffsetMs() {
    return this._latencyOffsetMs.asReadonly();
  }

  /** Emits when a take actually begins capturing (e.g. when a quantized take reaches its boundary). */
  public get recordingStarted$(): Observable<RecordingStarted> {
    return this._recordingStarted.asObservable();
  }

  /** What the browser says its own output path adds; a starting point for the offset. */
  public get reportedOutputLatencyMs() {
    return this._reportedOutputLatencyMs.asReadonly();
  }

  public get selectedDeviceId() {
    return this._selectedDeviceId.asReadonly();
  }

  public get status() {
    return this._status.asReadonly();
  }

  private readonly _areLoopsMuted = signal(false);
  /** One bar of clicks, kept while the grid and sample rate stay the same. */
  private _clickBar: { key: string; buffer: AudioBuffer } | undefined;
  private _clickVolume = 0;
  private readonly _error = signal<AudioErrorCode | null>(null);
  private readonly _gateThresholdDb = signal<number | null>(null);
  private _graph: AudioGraph | undefined;
  private _input: InputConnection | undefined;
  private readonly _inputDevices = signal<InputDevice[]>([]);
  private readonly _inputGain = signal(DEFAULT_INPUT_GAIN);
  private readonly _inputInterrupted = new Subject<void>();
  private readonly _inputLevel = signal<InputLevel>({ peak: 0, rms: 0 });
  private readonly _isCalibrating = signal(false);
  private readonly _isDetectingNoise = signal(false);
  private readonly _isGateOpen = signal(true);
  private readonly _isInputConnected = signal(false);
  private readonly _isMonitorEnabled = signal(true);
  private readonly _isSuspended = signal(false);
  private _lastTakeId = 0;
  private readonly _latencyOffsetMs = signal(0);
  private _measurement: Measurement | undefined;
  private _metronome: MetronomeVoice | undefined;
  private readonly _recordingStarted = new Subject<RecordingStarted>();

  private readonly _refreshDevicesOnChange = (): void => {
    void this._refreshDevices();
  };

  private readonly _reportedOutputLatencyMs = signal<number | null>(null);
  private readonly _selectedDeviceId = signal('');
  private readonly _status = signal<AudioEngineStatus>('idle');
  private readonly _takeIdToTake = new Map<number, Take>();
  private readonly _trackIdToPlayback = new Map<number, TrackPlayback>();

  /* --- CONSTRUCTOR & LIFECYCLE HOOKS --- */

  public ngOnDestroy(): void {
    this._abortMeasurement('cancelled');
    for (const playback of this._trackIdToPlayback.values()) {
      if (playback.voice) {
        this._disconnectParts([...playback.voice.layerIdToParts.values()].flat());
        playback.voice.fade.disconnect();
      }
      playback.gain.disconnect();
    }
    this._trackIdToPlayback.clear();
    for (const take of this._takeIdToTake.values()) {
      take.pending?.reject(new Error('Audio engine destroyed'));
    }
    this._takeIdToTake.clear();
    this.stopMetronome();
    this._disconnectInput();
    this._getMediaDevices()?.removeEventListener('devicechange', this._refreshDevicesOnChange);

    if (this._graph) {
      const { context, inputGain, monitorGain, loopBus, clickBus, recorder } = this._graph;
      recorder.port.onmessage = null;
      recorder.onprocessorerror = null;
      context.onstatechange = null;
      recorder.port.close();
      for (const node of [inputGain, monitorGain, loopBus, clickBus, recorder]) {
        node.disconnect();
      }
      void context.close();
      this._graph = undefined;
    }
    this._inputInterrupted.complete();
    this._recordingStarted.complete();
  }

  /* --- PUBLIC METHODS --- */

  /**
   * Adds buffers to a layer of a playing track (an overdub segment, or a redone layer),
   * fading in so joining mid-waveform doesn't click. Does nothing if the track isn't playing.
   */
  public addLayerBuffers(trackId: number, layerId: number, buffers: readonly AudioBuffer[]): void {
    const voice = this._trackIdToPlayback.get(trackId)?.voice;
    if (!voice) {
      return;
    }
    const { context } = voice.fade;
    const part = this._startPart(context, voice, buffers, this.getPlaybackStartFrame(), true);
    voice.layerIdToParts.set(layerId, [...(voice.layerIdToParts.get(layerId) ?? []), part]);
  }

  /**
   * Measures the round trip from output to input and applies it as the latency offset.
   * Plays a few clicks and listens for them on the input, so the output must reach the
   * input: a cable from the interface's output to its input, or a mic near the speakers.
   * Loops keep running in time but are muted meanwhile, as is the monitor (it would echo
   * the clicks). Resolves to the offset in ms; rejects with a CalibrationError.
   */
  public async calibrateLatency(): Promise<number> {
    const graph = this._requireGraph();
    if (this._measurement) {
      throw new Error('A measurement is already running');
    }
    if (!this._isInputConnected()) {
      throw new CalibrationError('no-input');
    }
    const { context } = graph;
    const { sampleRate } = context;

    const clickSamples = this._latencyCalibration.createClickSamples(sampleRate);
    const click = context.createBuffer(1, clickSamples.length, sampleRate);
    click.getChannelData(0).set(clickSamples);

    const spacingFrames = this._loopTiming.toFrames(CALIBRATION_CLICK_SPACING_SECONDS, sampleRate);
    const firstClickFrame =
      this.getPlaybackStartFrame() +
      this._loopTiming.toFrames(CALIBRATION_LEAD_IN_SECONDS, sampleRate);
    const clickOffsets = Array.from(
      { length: CALIBRATION_CLICK_COUNT },
      (_, index) => index * spacingFrames,
    );
    // Each click is searched for over the longest offset the setting allows.
    const windowFrames = this._loopTiming.toFrames(MAX_LATENCY_OFFSET_MS / 1000, sampleRate);

    // Straight to the speakers: the loop bus and monitor are muted meanwhile.
    const output = context.createGain();
    output.connect(context.destination);
    const sources = clickOffsets.map((offset) => {
      const source = context.createBufferSource();
      source.buffer = click;
      source.connect(output);
      source.start((firstClickFrame + offset) / sampleRate);
      return source;
    });
    const measurement = this._beginMeasurement(firstClickFrame, () => {
      for (const source of sources) {
        source.stop();
        source.disconnect();
      }
      output.disconnect();
      this._isCalibrating.set(false);
    });
    this._isCalibrating.set(true);

    try {
      const lastClickOffset = clickOffsets.at(-1) ?? 0;
      const take = await this.stopRecording(
        measurement.takeId,
        firstClickFrame + lastClickOffset + windowFrames,
      );
      const result = this._latencyCalibration.measureClickLatency(
        take.buffer.getChannelData(0),
        clickOffsets,
        windowFrames,
        sampleRate,
      );
      if ('failure' in result) {
        throw new CalibrationError(result.failure);
      }
      this.setLatencyOffset((result.latencyFrames / sampleRate) * 1000);
      return this._latencyOffsetMs();
    } catch (error) {
      throw error instanceof CalibrationError
        ? error
        : new CalibrationError(measurement.abortReason ?? 'cancelled');
    } finally {
      this._finishMeasurement(measurement);
    }
  }

  public cancelCalibration(): void {
    if (this._isCalibrating()) {
      this._abortMeasurement('cancelled');
    }
  }

  public cancelNoiseDetection(): void {
    if (this._isDetectingNoise()) {
      this._abortMeasurement('cancelled');
    }
  }

  public cancelRecording(takeId: number): void {
    const take = this._takeIdToTake.get(takeId);
    if (!take) {
      return;
    }
    this._takeIdToTake.delete(takeId);
    this._postToRecorder({ type: 'cancel', takeId });
    take.pending?.reject(new Error('Recording cancelled'));
  }

  /**
   * Places an overdub segment at its position in the loop, in a buffer one master length
   * long (silent elsewhere). A segment never spans a loop boundary, so it fits.
   * Fades soften the very start and end of an overdub pass, where the audio starts or
   * stops abruptly.
   */
  public createLayerSegment(
    take: RecordedTake,
    masterLoop: MasterLoop,
    fades: SegmentFades,
  ): AudioBuffer {
    const context = this._requireGraph().context;
    const { lengthFrames } = masterLoop;
    const segment = context.createBuffer(1, lengthFrames, context.sampleRate);
    const output = segment.getChannelData(0);
    const input = take.buffer.getChannelData(0);
    const fadeFrames = Math.min(
      this._loopTiming.toFrames(FADE_SECONDS, context.sampleRate),
      Math.floor(input.length / 2),
    );
    const position = this._loopTiming.getLoopOffsetFrames(take.startFrame, masterLoop);

    for (let i = 0; i < input.length; i++) {
      let gain = 1;
      if (fades.fadeIn && i < fadeFrames) {
        gain = i / fadeFrames;
      } else if (fades.fadeOut && i >= input.length - fadeFrames) {
        gain = (input.length - 1 - i) / fadeFrames;
      }
      const outputIndex = (position + i) % lengthFrames;
      output[outputIndex] = (output[outputIndex] ?? 0) + (input[i] ?? 0) * gain;
    }
    return segment;
  }

  /**
   * Listens to the input for a couple of seconds and sets the gate threshold just above
   * the loudest noise heard, so the player must stay quiet meanwhile. Loops keep running
   * in time but are muted, as is the monitor, so they aren't measured as noise. Resolves
   * to what was heard and the threshold set; rejects with a NoiseDetectionError.
   */
  public async detectNoise(): Promise<DetectedNoise> {
    const graph = this._requireGraph();
    if (this._measurement) {
      throw new Error('A measurement is already running');
    }
    if (!this._isInputConnected()) {
      throw new NoiseDetectionError('no-input');
    }
    const { sampleRate } = graph.context;
    const startFrame =
      this.getCurrentFrame() +
      this._loopTiming.toFrames(NOISE_DETECTION_LEAD_IN_SECONDS, sampleRate);
    const measurement = this._beginMeasurement(startFrame, () => this._isDetectingNoise.set(false));
    this._isDetectingNoise.set(true);
    // The gain at the start: changing it midway would skew the result, so the UI locks it.
    const inputGain = this._inputGain();

    try {
      const take = await this.stopRecording(
        measurement.takeId,
        startFrame + this._loopTiming.toFrames(NOISE_DETECTION_SECONDS, sampleRate),
      );
      const result = this._decibels.getThresholdFromNoise(take.buffer.getChannelData(0), inputGain);
      if ('failure' in result) {
        throw new NoiseDetectionError(result.failure);
      }
      this.setGateThreshold(result.thresholdDb);
      return result;
    } catch (error) {
      throw error instanceof NoiseDetectionError
        ? error
        : new NoiseDetectionError(measurement.abortReason ?? 'cancelled');
    } finally {
      this._finishMeasurement(measurement);
    }
  }

  /**
   * The audio-clock frame you are hearing right now. Output passes through buffers on its
   * way to the speakers, so what you hear lags the clock by the output latency.
   */
  public getAudibleFrame(): number {
    const { context } = this._requireGraph();
    const outputLatencySeconds = context.baseLatency + (context.outputLatency || 0);
    return this._loopTiming.toFrames(
      context.currentTime - outputLatencySeconds,
      context.sampleRate,
    );
  }

  /** The current audio-clock position, in frames since the context started. */
  public getCurrentFrame(): number {
    const context = this._requireGraph().context;
    return this._loopTiming.toFrames(context.currentTime, context.sampleRate);
  }

  /** The earliest frame playback can be scheduled on reliably. */
  public getPlaybackStartFrame(): number {
    const context = this._requireGraph().context;
    return this._loopTiming.toFramesCeil(
      context.currentTime + PLAYBACK_LOOKAHEAD_SECONDS,
      context.sampleRate,
    );
  }

  public getSampleRate(): number {
    return this._requireGraph().context.sampleRate;
  }

  /** Sums equal-length buffers into one, e.g. an overdub pass's segments into its layer. */
  public mixBuffers(buffers: readonly AudioBuffer[]): AudioBuffer {
    const context = this._requireGraph().context;
    const lengthFrames = buffers[0]?.length ?? 0;
    const mix = context.createBuffer(1, Math.max(1, lengthFrames), context.sampleRate);
    const output = mix.getChannelData(0);
    for (const buffer of buffers) {
      const input = buffer.getChannelData(0);
      for (let i = 0; i < lengthFrames; i++) {
        output[i] = (output[i] ?? 0) + (input[i] ?? 0);
      }
    }
    return mix;
  }

  /**
   * Starts looping a track's layers, phase-locked to the master loop, at `startFrame`
   * (a loop boundary) or as soon as possible.
   *
   * Each buffer gets its own looping AudioBufferSourceNode. Looping sources wrap inside
   * the audio thread with no gap, so loop points are seamless. All of them are started
   * with the same `when` and `offset`, which keeps every layer and track sample-aligned.
   */
  public playTrack(
    trackId: number,
    layers: readonly Layer[],
    masterLoop: MasterLoop,
    startFrame?: number,
  ): void {
    const { context } = this._requireGraph();
    this.stopTrack(trackId);
    const playback = this._getTrackPlayback(trackId);

    const earliestFrame = this.getPlaybackStartFrame();
    const playFrame = Math.max(startFrame ?? earliestFrame, earliestFrame);
    const when = playFrame / context.sampleRate;

    const fade = context.createGain();
    fade.gain.value = 0;
    fade.gain.setValueAtTime(0, when);
    fade.gain.linearRampToValueAtTime(1, when + FADE_SECONDS);
    fade.connect(playback.gain);

    const voice: PlaybackVoice = { fade, masterLoop, layerIdToParts: new Map() };
    for (const layer of layers) {
      voice.layerIdToParts.set(layer.layerId, [
        this._startPart(context, voice, layer.buffers, playFrame, false),
      ]);
    }
    playback.voice = voice;
  }

  public async reconnectInput(): Promise<void> {
    if (this._status() !== 'running') {
      return;
    }
    await this._connectInput(this._selectedDeviceId() || undefined);
  }

  /** Fades one layer out of a playing track (undo, or a discarded overdub). */
  public removeLayer(trackId: number, layerId: number): void {
    const voice = this._trackIdToPlayback.get(trackId)?.voice;
    const parts = voice?.layerIdToParts.get(layerId);
    if (!voice || !parts) {
      return;
    }
    voice.layerIdToParts.delete(layerId);
    const now = voice.fade.context.currentTime;
    for (const part of parts) {
      this._fadeOut(part.gain, now);
    }
    this._stopParts(parts, now + FADE_SECONDS);
  }

  /**
   * Swaps a playing layer's buffers for equivalent ones (an overdub pass's segments for
   * their mix). The old sources stop on exactly the frame the new ones start, so the
   * output doesn't change at all.
   */
  public replaceLayerBuffers(
    trackId: number,
    layerId: number,
    buffers: readonly AudioBuffer[],
  ): void {
    const voice = this._trackIdToPlayback.get(trackId)?.voice;
    const oldParts = voice?.layerIdToParts.get(layerId);
    if (!voice || !oldParts) {
      return;
    }
    const { context } = voice.fade;
    const swapFrame = this.getPlaybackStartFrame();
    const part = this._startPart(context, voice, buffers, swapFrame, false);
    this._stopParts(oldParts, swapFrame / context.sampleRate);
    voice.layerIdToParts.set(layerId, [part]);
  }

  /** Resumes audio the browser or OS suspended. Must be called from a user gesture. */
  public async resumeAudio(): Promise<void> {
    try {
      await this._graph?.context.resume();
    } catch {
      this._error.set('start-failed');
    }
  }

  public async selectDevice(deviceId: string): Promise<void> {
    if (this._status() !== 'running' || deviceId === this._selectedDeviceId()) {
      return;
    }
    // Any take in progress would mix two devices, so it is discarded before the switch.
    this._abortMeasurement('input-lost');
    this._inputInterrupted.next();
    await this._connectInput(deviceId);
  }

  /** Sets the noise gate threshold in dBFS (before the input gain), or null to turn it off. */
  /** The metronome's level, 0..1. Mute all doesn't touch it. */
  public setClickVolume(volume: number): void {
    this._clickVolume = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0;
    // Measuring keeps the click muted; the new setting applies once it finishes.
    if (this._graph && !this._measurement) {
      this._rampGain(this._graph.clickBus, this._clickVolume);
    }
  }

  public setGateThreshold(decibels: number | null): void {
    this._gateThresholdDb.set(decibels);
    this._applyGateThreshold();
  }

  public setInputGain(gain: number): void {
    this._inputGain.set(gain);
    if (this._graph) {
      this._rampGain(this._graph.inputGain, gain);
    }
    this._applyGateThreshold();
  }

  /**
   * Your playing reaches the recorder later than the loop you hear it against: by the
   * output latency (loop to your ears) plus the input latency (guitar to the recorder).
   * Recording that much later lines new audio up with the loop.
   */
  public setLatencyOffset(milliseconds: number): void {
    const clamped = Math.min(MAX_LATENCY_OFFSET_MS, Math.max(0, Math.round(milliseconds)));
    this._latencyOffsetMs.set(Number.isFinite(clamped) ? clamped : 0);
  }

  /** Silences or restores every loop at once; the input and monitor are untouched. */
  public setLoopsMuted(isMuted: boolean): void {
    this._areLoopsMuted.set(isMuted);
    // Measuring keeps the loops muted; the new setting applies once it finishes.
    if (this._graph && !this._measurement) {
      this._rampGain(this._graph.loopBus, this._getLoopBusGain());
    }
  }

  public setMonitorEnabled(isEnabled: boolean): void {
    this._isMonitorEnabled.set(isEnabled);
    // Measuring keeps the monitor muted; the new setting applies once it finishes.
    if (this._graph && !this._measurement) {
      this._rampGain(this._graph.monitorGain, isEnabled ? 1 : 0);
    }
  }

  public setTrackVolume(trackId: number, volume: number): void {
    if (!this._graph) {
      return;
    }
    this._rampGain(this._getTrackPlayback(trackId).gain, volume);
  }

  /** Must be called from a user gesture: browsers only let audio start after one. */
  public async start(): Promise<void> {
    if (this._status() !== 'idle') {
      return;
    }
    const mediaDevices = this._getMediaDevices();
    if (mediaDevices === undefined || typeof AudioWorkletNode === 'undefined') {
      this._error.set('unsupported');
      return;
    }

    this._status.set('starting');
    this._error.set(null);
    let context: AudioContext | undefined;
    try {
      // 'interactive' asks for the smallest output buffer the device supports.
      context = new AudioContext({ latencyHint: 'interactive' });
      // resume() is called before any await so it still counts as part of the click.
      await Promise.all([context.resume(), context.audioWorklet.addModule(RECORDER_PROCESSOR_URL)]);
      this._graph = this._createGraph(context);
      this._applyGateThreshold();
    } catch {
      void context?.close();
      this._status.set('idle');
      this._error.set('start-failed');
      return;
    }

    const outputLatencySeconds = context.baseLatency + (context.outputLatency || 0);
    this._reportedOutputLatencyMs.set(Math.round(outputLatencySeconds * 1000));
    mediaDevices.addEventListener('devicechange', this._refreshDevicesOnChange);
    // Watched only from here on: the context is legitimately suspended while starting.
    context.onstatechange = () => this._isSuspended.set(context.state !== 'running');
    this._status.set('running');
    await this._connectInput();
  }

  /**
   * Begins a take at loop-timeline frame `startFrame` (now, or a future loop boundary)
   * and returns its id. Several takes can run at once.
   */
  /**
   * Plays the click in time with a tempo-mode loop, from `fromFrame` (or as soon as
   * possible) until `untilFrame` (or until stopped). Beat 1 of every bar falls on the
   * loop's anchor plus a whole number of bars, so it also counts the bar before the loop.
   * Asking again for the same loop leaves the running click alone.
   */
  public startMetronome(
    masterLoop: MasterLoop,
    grid: LoopGrid,
    fromFrame?: number,
    untilFrame?: number,
  ): void {
    const key = [masterLoop.anchorFrame, grid.barFrames, grid.beatsPerBar, untilFrame].join(':');
    if (this._metronome?.key === key) {
      return;
    }
    this.stopMetronome();
    const { context, clickBus } = this._requireGraph();
    const earliestFrame = this.getPlaybackStartFrame();
    const startFrame = Math.max(fromFrame ?? earliestFrame, earliestFrame);
    if (untilFrame !== undefined && startFrame >= untilFrame) {
      return;
    }

    const gain = context.createGain();
    gain.connect(clickBus);
    const source = context.createBufferSource();
    source.buffer = this._getClickBar(context, grid);
    source.loop = true;
    source.connect(gain);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    const barLoop: MasterLoop = {
      anchorFrame: masterLoop.anchorFrame,
      lengthFrames: grid.barFrames,
    };
    const offsetFrames = this._loopTiming.getLoopOffsetFrames(startFrame, barLoop);
    source.start(startFrame / context.sampleRate, offsetFrames / context.sampleRate);
    if (untilFrame !== undefined) {
      source.stop(untilFrame / context.sampleRate);
    }
    this._metronome = { key, gain, source };
  }

  public startRecording(startFrame = this.getCurrentFrame(), kind: TakeKind = 'loop'): number {
    const context = this._requireGraph().context;
    return this._startTake(
      startFrame,
      kind,
      this._loopTiming.toFrames(this._latencyOffsetMs() / 1000, context.sampleRate),
    );
  }

  /** Fades the click out. Safe to call when it isn't playing. */
  public stopMetronome(): void {
    const metronome = this._metronome;
    this._metronome = undefined;
    if (!metronome || !this._graph) {
      return;
    }
    const now = this._graph.context.currentTime;
    this._fadeOut(metronome.gain, now);
    metronome.source.stop(now + FADE_SECONDS);
  }

  /**
   * Ends a take at loop-timeline frame `stopFrame` and resolves once the worklet has
   * delivered every sample. Can be called right after startRecording with a future frame
   * to record an exact length, and called again to end it earlier (the same promise is
   * returned).
   */
  public stopRecording(takeId: number, stopFrame = this.getCurrentFrame()): Promise<RecordedTake> {
    const take = this._takeIdToTake.get(takeId);
    const graph = this._graph;
    if (!take || !graph) {
      return Promise.reject(new Error('No recording in progress'));
    }
    if (take.pending && take.promise) {
      if (stopFrame < take.pending.stopFrame) {
        take.pending.stopFrame = stopFrame;
        this._postStop(takeId, take, graph.context);
      }
      return take.promise;
    }

    take.promise = new Promise((resolve, reject) => {
      take.pending = { stopFrame, resolve, reject };
    });
    // Callers that drop a take (e.g. on teardown) shouldn't trigger unhandled-rejection
    // noise; anyone awaiting it still sees the rejection.
    take.promise.catch(() => undefined);
    this._postStop(takeId, take, graph.context);
    return take.promise;
  }

  /** Fades the track out and stops it; nothing is cleared. */
  public stopTrack(trackId: number): void {
    const playback = this._trackIdToPlayback.get(trackId);
    const voice = playback?.voice;
    if (!playback || !voice) {
      return;
    }
    playback.voice = undefined;

    const { context } = voice.fade;
    const now = context.currentTime;
    this._fadeOut(voice.fade, now);
    const parts = [...voice.layerIdToParts.values()].flat();
    this._stopParts(parts, now + FADE_SECONDS, voice.fade);
  }

  /* --- PRIVATE METHODS --- */

  private _abortMeasurement(reason: MeasurementAbortReason): void {
    const measurement = this._measurement;
    if (!measurement || measurement.abortReason) {
      return;
    }
    measurement.abortReason = reason;
    this.cancelRecording(measurement.takeId);
  }

  /**
   * The worklet sees the input after the gain, so the threshold is scaled by the gain to
   * keep comparing the signal before it: the threshold keeps matching the noise however
   * the gain is set. (At a gain of 0 the threshold is 0, "off", but nothing gets through.)
   */
  private _applyGateThreshold(): void {
    const decibels = this._gateThresholdDb();
    const isBypassed = decibels === null || this._measurement !== undefined;
    const threshold = isBypassed ? 0 : this._decibels.fromDecibels(decibels) * this._inputGain();
    this._postToRecorder({ type: 'gate', threshold });
  }

  /**
   * Mutes loops and monitor, bypasses the gate (the raw input is what is measured), and
   * records from `startFrame` on the raw audio clock, with no latency offset.
   */
  private _beginMeasurement(startFrame: number, cleanUp: () => void): Measurement {
    const graph = this._requireGraph();
    this._rampGain(graph.monitorGain, 0);
    this._rampGain(graph.loopBus, 0);
    this._rampGain(graph.clickBus, 0);
    const measurement: Measurement = {
      takeId: this._startTake(startFrame, 'segment', 0),
      abortReason: undefined,
      cleanUp,
    };
    this._measurement = measurement;
    this._applyGateThreshold();
    return measurement;
  }

  private _completeTake(takeId: number, capturedStartFrame: number, lengthFrames: number): void {
    const take = this._takeIdToTake.get(takeId);
    const pending = take?.pending;
    if (!take || !pending) {
      return;
    }
    this._takeIdToTake.delete(takeId);

    // Back onto the loop timeline: the audio captured at frame F + latency belongs at F.
    const startFrame = capturedStartFrame - take.latencyFrames;
    const takeFrames = Math.min(lengthFrames, pending.stopFrame - startFrame);
    if (takeFrames <= 0 || !this._graph) {
      pending.reject(new Error('Recording was empty'));
      return;
    }
    const { context } = this._graph;
    const samples = this._joinChunks(take.chunks, lengthFrames);
    const buffer =
      take.kind === 'loop'
        ? this._createLoopBuffer(context, samples, takeFrames)
        : this._createRawBuffer(context, samples, takeFrames);
    pending.resolve({ buffer, startFrame });
  }

  private async _connectInput(deviceId?: string): Promise<void> {
    const mediaDevices = this._getMediaDevices();
    const graph = this._graph;
    if (!mediaDevices || !graph) {
      return;
    }

    // Browser voice processing is built for calls and wrecks instrument audio
    // (gating, pumping, and filtering), so it is all switched off.
    const constraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };

    let stream: MediaStream;
    try {
      stream = await mediaDevices.getUserMedia({ audio: constraints });
    } catch (error) {
      this._disconnectInput();
      this._error.set(this._audioErrors.toAudioErrorCode(error));
      await this._refreshDevices();
      return;
    }

    this._disconnectInput();
    const source = graph.context.createMediaStreamSource(stream);
    source.connect(graph.inputGain);
    this._input = { stream, source };

    const [track] = stream.getAudioTracks();
    track?.addEventListener('ended', () => this._handleInputEnded(stream));

    this._selectedDeviceId.set(track?.getSettings().deviceId ?? deviceId ?? '');
    this._isInputConnected.set(true);
    this._error.set(null);
    await this._refreshDevices();
    // Monitoring a built-in mic through speakers squeals, so it defaults off there.
    this.setMonitorEnabled(!this.isBuiltInMicSelected());
  }

  private _createGraph(context: AudioContext): AudioGraph {
    // Interfaces usually put the guitar on input 1 of a stereo pair. A normal stereo-to-
    // mono mix would halve its level, so 'discrete' + 1 channel keeps only channel 1.
    const inputGain = context.createGain();
    inputGain.channelCount = 1;
    inputGain.channelCountMode = 'explicit';
    inputGain.channelInterpretation = 'discrete';
    inputGain.gain.value = this._inputGain();

    const monitorGain = context.createGain();
    monitorGain.gain.value = this._isMonitorEnabled() ? 1 : 0;

    const loopBus = context.createGain();
    loopBus.gain.value = this._getLoopBusGain();

    // The metronome skips the loop bus, so Mute all leaves it playing.
    const clickBus = context.createGain();
    clickBus.gain.value = this._clickVolume;

    const { sampleRate } = context;
    const recorderOptions: RecorderOptions = {
      chunkFrames: RECORDER_CHUNK_FRAMES,
      historyFrames: Math.round(sampleRate * RECORDER_HISTORY_SECONDS),
      levelIntervalFrames: Math.round(sampleRate / LEVEL_UPDATES_PER_SECOND),
      gateAttackFrames: Math.max(1, this._loopTiming.toFrames(GATE_ATTACK_SECONDS, sampleRate)),
      gateHoldFrames: this._loopTiming.toFrames(GATE_HOLD_SECONDS, sampleRate),
      gateReleaseFrames: Math.max(1, this._loopTiming.toFrames(GATE_RELEASE_SECONDS, sampleRate)),
    };
    // The recorder outputs the gated input, which feeds the monitor. That path to the
    // destination matters even while the monitor is muted: Chrome only runs nodes the
    // destination "pulls" on, so it keeps process() being called.
    const recorder = new AudioWorkletNode(context, RECORDER_PROCESSOR_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: recorderOptions,
    });
    recorder.port.onmessage = (event: MessageEvent<RecorderEvent>) =>
      this._handleRecorderEvent(event.data);
    recorder.onprocessorerror = () => this._handleRecorderFailure();

    inputGain.connect(recorder);
    recorder.connect(monitorGain);
    monitorGain.connect(context.destination);
    loopBus.connect(context.destination);
    clickBus.connect(context.destination);

    return { context, inputGain, monitorGain, loopBus, clickBus, recorder };
  }

  /**
   * Builds the loop buffer and smooths its loop point.
   *
   * When a loop wraps, its last sample is followed by its first, and those two are
   * usually far apart: an audible click. The few ms recorded just after the loop end are
   * the natural continuation of the last sample, so blending them into the start
   * (fading the tail out while the real start fades in) makes the wrap continuous.
   * Equal-power curves (sin/cos) keep the loudness steady through the blend.
   */
  private _createLoopBuffer(
    context: AudioContext,
    samples: Float32Array,
    loopFrames: number,
  ): AudioBuffer {
    const buffer = this._createRawBuffer(context, samples, loopFrames);
    const channel = buffer.getChannelData(0);

    const crossfadeFrames = Math.min(
      samples.length - loopFrames,
      this._loopTiming.toFrames(LOOP_CROSSFADE_SECONDS, context.sampleRate),
      loopFrames,
    );
    for (let i = 0; i < crossfadeFrames; i++) {
      const position = (i / crossfadeFrames) * (Math.PI / 2);
      const startSample = samples[i] ?? 0;
      const tailSample = samples[loopFrames + i] ?? 0;
      channel[i] = startSample * Math.sin(position) + tailSample * Math.cos(position);
    }
    return buffer;
  }

  private _createRawBuffer(
    context: AudioContext,
    samples: Float32Array,
    lengthFrames: number,
  ): AudioBuffer {
    const buffer = context.createBuffer(1, lengthFrames, context.sampleRate);
    buffer.getChannelData(0).set(samples.subarray(0, lengthFrames));
    return buffer;
  }

  private _disconnectInput(): void {
    if (!this._input) {
      return;
    }
    this._input.source.disconnect();
    for (const track of this._input.stream.getTracks()) {
      track.stop();
    }
    this._input = undefined;
    this._isInputConnected.set(false);
  }

  private _disconnectParts(parts: readonly PlaybackPart[]): void {
    for (const part of parts) {
      for (const source of part.sources) {
        source.onended = null;
        source.disconnect();
      }
      part.gain.disconnect();
    }
  }

  private _fadeOut(node: GainNode, now: number): void {
    node.gain.cancelScheduledValues(now);
    // setTargetAtTime approaches 0 exponentially; three time constants is ~95% of the way.
    node.gain.setTargetAtTime(0, now, FADE_SECONDS / 3);
  }

  private _finishMeasurement(measurement: Measurement): void {
    measurement.cleanUp();
    this._measurement = undefined;
    this._applyGateThreshold();
    if (this._graph) {
      this._rampGain(this._graph.monitorGain, this._isMonitorEnabled() ? 1 : 0);
      this._rampGain(this._graph.loopBus, this._getLoopBusGain());
      this._rampGain(this._graph.clickBus, this._clickVolume);
    }
  }

  private _getClickBar(context: AudioContext, grid: LoopGrid): AudioBuffer {
    const key = [grid.barFrames, grid.beatsPerBar, context.sampleRate].join(':');
    if (this._clickBar?.key !== key) {
      const samples = this._metronomeClicks.createBarSamples(
        grid.barFrames,
        grid.beatsPerBar,
        context.sampleRate,
      );
      this._clickBar = { key, buffer: this._createRawBuffer(context, samples, grid.barFrames) };
    }
    return this._clickBar.buffer;
  }

  private _getLoopBusGain(): number {
    return this._areLoopsMuted() ? 0 : 1;
  }

  private _getMediaDevices(): MediaDevices | undefined {
    return this._document.defaultView?.navigator.mediaDevices;
  }

  private _getTrackPlayback(trackId: number): TrackPlayback {
    const existing = this._trackIdToPlayback.get(trackId);
    if (existing) {
      return existing;
    }
    const { context, loopBus } = this._requireGraph();
    const gain = context.createGain();
    gain.connect(loopBus);
    const playback: TrackPlayback = { gain, voice: undefined };
    this._trackIdToPlayback.set(trackId, playback);
    return playback;
  }

  private _handleInputEnded(stream: MediaStream): void {
    if (this._input?.stream !== stream) {
      return;
    }
    this._disconnectInput();
    this._error.set('device-unplugged');
    this._abortMeasurement('input-lost');
    this._inputInterrupted.next();
    void this._refreshDevices();
  }

  private _handleRecorderEvent(event: RecorderEvent): void {
    switch (event.type) {
      case 'level':
        this._inputLevel.set({ peak: event.peak, rms: event.rms });
        this._isGateOpen.set(event.isGateOpen);
        break;
      case 'started': {
        const take = this._takeIdToTake.get(event.takeId);
        if (take) {
          this._recordingStarted.next({
            takeId: event.takeId,
            startFrame: event.startFrame - take.latencyFrames,
          });
        }
        break;
      }
      case 'chunk':
        // Copy the audio out, then hand the original back so the worklet can reuse it.
        // Chunks from a cancelled take are dropped but still recycled.
        this._takeIdToTake.get(event.takeId)?.chunks.push(event.chunk.slice(0, event.length));
        this._postToRecorder({ type: 'recycle', chunk: event.chunk }, [event.chunk.buffer]);
        break;
      case 'recorded':
        this._completeTake(event.takeId, event.startFrame, event.lengthFrames);
        break;
    }
  }

  /**
   * The worklet threw and has stopped for good, so nothing more can be recorded. Takes in
   * progress are discarded; existing loops play on, since playback doesn't use it.
   */
  private _handleRecorderFailure(): void {
    this._error.set('recorder-failed');
    this._abortMeasurement('input-lost');
    this._inputInterrupted.next();
    for (const [takeId, take] of this._takeIdToTake) {
      this._takeIdToTake.delete(takeId);
      take.pending?.reject(new Error('Recorder failed'));
    }
  }

  private _joinChunks(chunks: Float32Array[], lengthFrames: number): Float32Array {
    const samples = new Float32Array(lengthFrames);
    let offset = 0;
    for (const chunk of chunks) {
      if (offset >= lengthFrames) {
        break;
      }
      const count = Math.min(chunk.length, lengthFrames - offset);
      samples.set(chunk.subarray(0, count), offset);
      offset += count;
    }
    return samples;
  }

  private _postStop(takeId: number, take: Take, context: AudioContext): void {
    if (!take.pending) {
      return;
    }
    // Loop takes record a little extra for the loop-point crossfade.
    const crossfadeFrames =
      take.kind === 'loop'
        ? this._loopTiming.toFrames(LOOP_CROSSFADE_SECONDS, context.sampleRate)
        : 0;
    this._postToRecorder({
      type: 'stop',
      takeId,
      stopFrame: take.pending.stopFrame + take.latencyFrames + crossfadeFrames,
    });
  }

  private _postToRecorder(command: RecorderCommand, transfer: Transferable[] = []): void {
    this._graph?.recorder.port.postMessage(command, transfer);
  }

  private _rampGain(node: GainNode, value: number): void {
    node.gain.setTargetAtTime(value, node.context.currentTime, GAIN_TIME_CONSTANT_SECONDS);
  }

  private async _refreshDevices(): Promise<void> {
    const mediaDevices = this._getMediaDevices();
    if (!mediaDevices) {
      return;
    }
    const devices = await mediaDevices.enumerateDevices();
    const inputDevices = devices
      .filter((device) => device.kind === 'audioinput')
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Input ${index + 1}`,
      }));
    this._inputDevices.set(inputDevices);

    if (inputDevices.length === 0 && !this._input) {
      this._error.set('no-input-device');
    }
  }

  private _requireGraph(): AudioGraph {
    if (!this._graph) {
      throw new Error('AudioEngine.start() must be called first');
    }
    return this._graph;
  }

  private _startPart(
    context: BaseAudioContext,
    voice: PlaybackVoice,
    buffers: readonly AudioBuffer[],
    playFrame: number,
    shouldFadeIn: boolean,
  ): PlaybackPart {
    const when = playFrame / context.sampleRate;
    const offset =
      this._loopTiming.getLoopOffsetFrames(playFrame, voice.masterLoop) / context.sampleRate;

    const gain = context.createGain();
    if (shouldFadeIn) {
      gain.gain.value = 0;
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(1, when + FADE_SECONDS);
    }
    gain.connect(voice.fade);

    const sources = buffers.map((buffer) => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start(when, offset);
      return source;
    });
    return { gain, sources };
  }

  private _startTake(startFrame: number, kind: TakeKind, latencyFrames: number): number {
    const takeId = ++this._lastTakeId;
    this._takeIdToTake.set(takeId, {
      kind,
      latencyFrames,
      chunks: [],
      pending: undefined,
      promise: undefined,
    });
    this._postToRecorder({ type: 'record', takeId, startFrame: startFrame + latencyFrames });
    return takeId;
  }

  /** Stops parts at `when`, then disconnects them (and `extraNode`) once they've ended. */
  private _stopParts(parts: readonly PlaybackPart[], when: number, extraNode?: AudioNode): void {
    const firstSource = parts.flatMap((part) => part.sources)[0];
    const disconnect = () => {
      this._disconnectParts(parts);
      extraNode?.disconnect();
    };
    if (!firstSource) {
      disconnect();
      return;
    }
    // All sources stop at the same moment, so one 'ended' covers them all.
    firstSource.onended = disconnect;
    for (const part of parts) {
      for (const source of part.sources) {
        source.stop(when);
      }
    }
  }
}
