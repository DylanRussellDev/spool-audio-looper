import { Service, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  ACTIVE_STATES,
  CAPTURING_STATES,
  DEFAULT_TRACK_VOLUME,
  LOOPS_MUTED_NOTICE,
  LOOPS_UNMUTED_NOTICE,
  NO_INPUT_NOTICE,
  RECORDING_DISCARDED_NOTICE,
  TRACK_COUNT,
} from '@resources/constants/looper';
import {
  CLICK_OFF_NOTICE,
  CLICK_ON_NOTICE,
  EMPTY_PLAYHEAD,
  LOCKED_TEMPO_SETTINGS,
} from '@resources/constants/tempo';
import { RecordedTake } from '@resources/interfaces/audio-engine';
import { CountIn, LoopGrid, PlayheadState, TempoPreferences } from '@resources/interfaces/tempo';
import {
  Layer,
  MasterLoop,
  OverdubPass,
  PendingCountIn,
  Track,
  TrackTake,
} from '@resources/interfaces/track';
import { FootswitchAction } from '@resources/models/track';

import { AudioEngine } from './audio-engine';
import { LoopTiming } from './loop-timing';
import { TempoSettings } from './tempo-settings';

/**
 * Looper rules: the per-track state machine, layers, undo/redo and master loop length.
 * Holds no audio nodes; every sound-producing step is delegated to AudioEngine.
 */
@Service()
export class LooperStore {
  /* --- INJECTIONS --- */

  private readonly _engine = inject(AudioEngine);
  private readonly _loopTiming = inject(LoopTiming);
  private readonly _tempo = inject(TempoSettings);

  /* --- STATE & COMPUTED VARIABLES --- */

  /** Mute all: every loop is silenced but keeps its place. Recording still works. */
  public readonly areLoopsMuted = this._engine.areLoopsMuted;

  public readonly canRedo = computed(() => {
    const track = this._lastTouchedTrack();
    return (
      track !== undefined &&
      (track.state === 'playing' || track.state === 'stopped') &&
      track.redoLayers.length > 0
    );
  });

  // The first layer is the track's base recording; Clear removes that, Undo never does.
  public readonly canUndo = computed(() => {
    const track = this._lastTouchedTrack();
    if (!track) {
      return false;
    }
    if (track.state === 'overdubbing') {
      return true;
    }
    return (track.state === 'playing' || track.state === 'stopped') && track.layers.length > 1;
  });

  public readonly isAnyTrackActive = computed(() =>
    this._tracks().some((track) => ACTIVE_STATES.has(track.state)),
  );

  public readonly isAnyTrackCapturing = computed(() =>
    this._tracks().some((track) => CAPTURING_STATES.has(track.state)),
  );

  /**
   * BPM, time signature, bars and the Tempo toggle define the loop, so they're locked
   * while any track holds audio or is about to.
   */
  public readonly isTempoLocked = computed(() =>
    this._tracks().some((track) => track.state !== 'empty'),
  );

  /** The track Undo and Redo act on. */
  public get lastTouchedTrackId() {
    return this._lastTouchedTrackId.asReadonly();
  }

  public get masterLoop() {
    return this._masterLoop.asReadonly();
  }

  public get notice() {
    return this._notice.asReadonly();
  }

  public get tempo() {
    return this._tempo.preferences;
  }

  public get tracks() {
    return this._tracks.asReadonly();
  }

  /** The count-in before a tempo-mode loop starts, while its first bar is counted. */
  private _countIn: PendingCountIn | null = null;

  private readonly _finishingTrackIds = new Set<number>();
  private _lastLayerId = 0;

  private readonly _lastTouchedTrack = computed(() =>
    this._tracks().find((track) => track.trackId === this._lastTouchedTrackId()),
  );

  private readonly _lastTouchedTrackId = signal<number | null>(null);
  private readonly _masterLoop = signal<MasterLoop | null>(null);
  private readonly _notice = signal('');
  private readonly _trackIdsToOverdubAfterTake = new Set<number>();
  private readonly _trackIdsToStopAfterTake = new Set<number>();
  private readonly _trackIdToPass = new Map<number, OverdubPass>();

  // Takes and passes in flight per track. A result is used only if it still belongs to
  // the track's current take or pass when it arrives, so clears and resets can simply
  // drop the entry.
  private readonly _trackIdToTake = new Map<number, TrackTake>();

  private readonly _tracks = signal<Track[]>(this._createEmptyTracks());

  /* --- CONSTRUCTOR & LIFECYCLE HOOKS --- */

  constructor() {
    this._engine.inputInterrupted$.pipe(takeUntilDestroyed()).subscribe(() => this._discardTakes());
    this._engine.recordingStarted$
      .pipe(takeUntilDestroyed())
      .subscribe(({ takeId }) => this._markRecordingStarted(takeId));
    this._engine.setClickVolume(this._tempo.preferences().clickVolume);
  }

  /* --- PUBLIC METHODS --- */

  /** Permanent: drops every layer and the redo history. The track's volume is kept. */
  public clearTrack(trackId: number): void {
    if (!this._getTrack(trackId)) {
      return;
    }
    this._cancelTake(trackId);
    this._discardPass(trackId);
    this._engine.stopTrack(trackId);
    this._updateTrack(trackId, (track) => ({
      ...track,
      state: 'empty',
      layers: [],
      redoLayers: [],
    }));
    if (this._lastTouchedTrackId() === trackId) {
      this._lastTouchedTrackId.set(null);
    }
    this._resetMasterLoopIfAllEmpty();
    this._syncMetronome();
  }

  /**
   * Where in the master loop you are hearing right now, 0..1, or null while nothing is
   * playing (a restart then re-anchors the loop, so there is no position to show).
   */
  public getLoopProgress(): number | null {
    const masterLoop = this._masterLoop();
    if (!masterLoop || !this.isAnyTrackActive()) {
      return null;
    }
    const offset = this._loopTiming.getLoopOffsetFrames(this._engine.getAudibleFrame(), masterLoop);
    return offset / masterLoop.lengthFrames;
  }

  /**
   * Where the loop is as heard right now, plus, in tempo mode, the bar and beat and any
   * count before a waiting take. Read every animation frame, so it isn't a signal.
   */
  public getPlayhead(): PlayheadState {
    const masterLoop = this._masterLoop();
    if (!masterLoop || !this.isAnyTrackActive()) {
      return EMPTY_PLAYHEAD;
    }
    const audibleFrame = this._engine.getAudibleFrame();
    const { grid } = masterLoop;
    if (!grid) {
      return { ...EMPTY_PLAYHEAD, progress: this.getLoopProgress() };
    }
    const countIn = this._getCountIn(audibleFrame, grid);
    // Before the loop's first beat (a count-in), there is no position yet.
    if (audibleFrame < masterLoop.anchorFrame) {
      return { ...EMPTY_PLAYHEAD, countIn };
    }
    const offsetFrames = this._loopTiming.getLoopOffsetFrames(audibleFrame, masterLoop);
    const barIndex = Math.min(grid.bars - 1, Math.floor(offsetFrames / grid.barFrames));
    const beatFrames = grid.barFrames / grid.beatsPerBar;
    const beatIndex = Math.min(
      grid.beatsPerBar - 1,
      Math.floor((offsetFrames - barIndex * grid.barFrames) / beatFrames),
    );
    return {
      progress: offsetFrames / masterLoop.lengthFrames,
      barNumber: barIndex + 1,
      beatNumber: beatIndex + 1,
      countIn,
    };
  }

  public pressFootswitch(trackId: number, action: FootswitchAction): void {
    // Calibration and noise detection own the input and output until they finish.
    if (this._engine.isMeasuring()) {
      return;
    }
    this._notice.set('');
    this._lastTouchedTrackId.set(trackId);
    switch (action) {
      case 'tap':
        this.tapTrack(trackId);
        break;
      case 'double-tap':
        this.stopTrack(trackId);
        break;
      case 'hold':
        this.clearTrack(trackId);
        break;
    }
  }

  /** Restores the last-touched track's most recently undone layer. */
  public redo(): void {
    const trackId = this._lastTouchedTrackId();
    const track = this._lastTouchedTrack();
    if (trackId === null || !track || !this.canRedo()) {
      return;
    }
    const layer = track.redoLayers.at(-1);
    if (!layer) {
      return;
    }
    this._updateTrack(trackId, (current) => ({
      ...current,
      layers: [...current.layers, layer],
      redoLayers: current.redoLayers.slice(0, -1),
    }));
    this._engine.addLayerBuffers(trackId, layer.layerId, layer.buffers);
  }

  /** Stops and clears everything, back to a fresh launch. Input settings are untouched. */
  public resetAll(): void {
    for (const { trackId } of this._tracks()) {
      this._cancelTake(trackId);
      this._discardPass(trackId);
      this._engine.stopTrack(trackId);
      this._engine.setTrackVolume(trackId, DEFAULT_TRACK_VOLUME);
    }
    this._tracks.set(this._createEmptyTracks());
    this._masterLoop.set(null);
    this._lastTouchedTrackId.set(null);
    this._notice.set('');
    this._unmuteLoops();
    this._syncMetronome();
  }

  public setTrackVolume(trackId: number, volume: number): void {
    this._lastTouchedTrackId.set(trackId);
    this._updateTrack(trackId, (track) => ({ ...track, volume }));
    this._engine.setTrackVolume(trackId, volume);
  }

  /**
   * Double-tap. Because the first tap of a double-tap has already acted, this also undoes
   * whatever that tap started (a take or an overdub).
   */
  public stopTrack(trackId: number): void {
    const track = this._getTrack(trackId);
    if (!track) {
      return;
    }
    switch (track.state) {
      case 'armed':
      case 'recording':
        if (this._finishingTrackIds.has(trackId)) {
          // The first tap ended the master take; stop the loop as soon as it lands.
          this._trackIdsToStopAfterTake.add(trackId);
          return;
        }
        this._cancelTake(trackId);
        this._updateTrack(trackId, (current) => ({
          ...current,
          state: current.layers.length > 0 ? 'stopped' : 'empty',
        }));
        this._resetMasterLoopIfAllEmpty();
        break;
      case 'overdubbing':
        this._discardPass(trackId);
        this._engine.stopTrack(trackId);
        this._updateTrack(trackId, (current) => ({ ...current, state: 'stopped' }));
        break;
      case 'playing':
        // A pass that is just finishing still commits its layer; it's simply not heard.
        this._engine.stopTrack(trackId);
        this._updateTrack(trackId, (current) => ({ ...current, state: 'stopped' }));
        break;
      case 'empty':
      case 'stopped':
        break;
    }
    this._syncMetronome();
  }

  public tapTrack(trackId: number): void {
    const track = this._getTrack(trackId);
    if (!track) {
      return;
    }
    switch (track.state) {
      case 'empty':
        this._startRecording(trackId);
        break;
      case 'recording':
        // A cycle take ends on its own after exactly one master length.
        if (this._trackIdToTake.get(trackId)?.kind === 'master') {
          void this._finishMasterTake(trackId);
        } else if (this._isRecordingFirstTempoLoop()) {
          this._trackIdsToOverdubAfterTake.add(trackId);
          this._notice.set(`Track ${trackId} will overdub when the loop closes.`);
        }
        break;
      case 'playing':
        this._startOverdub(trackId);
        break;
      case 'overdubbing':
        this._endOverdub(trackId);
        break;
      case 'stopped':
        this._restartTrack(track);
        break;
      case 'armed':
        // Already waiting for the boundary to record.
        break;
    }
    this._syncMetronome();
  }

  /** The C key: turns the metronome click on or off, in tempo mode only. */
  public toggleClick(): void {
    const { isEnabled, isClickEnabled } = this._tempo.preferences();
    if (!isEnabled) {
      return;
    }
    this.updateTempo({ isClickEnabled: !isClickEnabled });
    this._notice.set(isClickEnabled ? CLICK_OFF_NOTICE : CLICK_ON_NOTICE);
  }

  public toggleMuteAll(): void {
    const isMuted = !this.areLoopsMuted();
    this._engine.setLoopsMuted(isMuted);
    this._notice.set(isMuted ? LOOPS_MUTED_NOTICE : LOOPS_UNMUTED_NOTICE);
  }

  /** Removes the last-touched track's newest layer (ending an overdub in progress first). */
  public undo(): void {
    const trackId = this._lastTouchedTrackId();
    if (trackId === null || !this.canUndo()) {
      return;
    }
    const pass = this._trackIdToPass.get(trackId);
    if (pass) {
      pass.shouldUndoAfterCommit = true;
      this._endOverdub(trackId);
      return;
    }
    this._undoTrack(trackId);
  }

  /** Changes tempo settings. Those that define the loop are ignored while locked. */
  public updateTempo(change: Partial<TempoPreferences>): void {
    if (this.isTempoLocked() && LOCKED_TEMPO_SETTINGS.some((setting) => setting in change)) {
      return;
    }
    this._tempo.update(change);
    if (change.clickVolume !== undefined) {
      this._engine.setClickVolume(this._tempo.preferences().clickVolume);
    }
    this._syncMetronome();
  }

  /* --- PRIVATE METHODS --- */

  private _abandonFailedTake(trackId: number, takeId: number): void {
    if (!this._isCurrentTake(trackId, takeId)) {
      return;
    }
    this._trackIdToTake.delete(trackId);
    this._trackIdsToStopAfterTake.delete(trackId);
    this._trackIdsToOverdubAfterTake.delete(trackId);
    this._clearCountIn(takeId);
    this._updateTrack(trackId, (track) => ({ ...track, state: 'empty' }));
    this._resetMasterLoopIfAllEmpty();
    this._syncMetronome();
  }

  private _cancelTake(trackId: number): void {
    const trackTake = this._trackIdToTake.get(trackId);
    this._trackIdToTake.delete(trackId);
    this._finishingTrackIds.delete(trackId);
    this._trackIdsToStopAfterTake.delete(trackId);
    this._trackIdsToOverdubAfterTake.delete(trackId);
    if (trackTake) {
      this._clearCountIn(trackTake.takeId);
      this._engine.cancelRecording(trackTake.takeId);
    }
  }

  private _clearCountIn(takeId: number): void {
    if (this._countIn?.takeId === takeId) {
      this._countIn = null;
    }
  }

  private _commitPass(trackId: number, pass: OverdubPass): void {
    this._trackIdToPass.delete(trackId);
    if (pass.segments.length === 0) {
      return;
    }
    const buffer =
      pass.segments.length === 1 ? pass.segments[0]! : this._engine.mixBuffers(pass.segments);
    if (pass.segments.length > 1) {
      // Frees the per-segment buffers without any audible change.
      this._engine.replaceLayerBuffers(trackId, pass.layerId, [buffer]);
    }
    // A new layer makes the undone ones unreachable, so the redo history goes.
    const layer: Layer = { layerId: pass.layerId, buffers: [buffer] };
    this._updateTrack(trackId, (track) => ({
      ...track,
      layers: [...track.layers, layer],
      redoLayers: [],
    }));
    if (pass.shouldUndoAfterCommit) {
      this._undoTrack(trackId);
    }
  }

  private _completeTake(trackId: number, take: RecordedTake): void {
    const trackTake = this._trackIdToTake.get(trackId);
    this._trackIdToTake.delete(trackId);
    if (trackTake) {
      this._clearCountIn(trackTake.takeId);
    }
    const shouldOverdub = this._trackIdsToOverdubAfterTake.delete(trackId);
    const masterLoop = this._masterLoop();
    if (!masterLoop) {
      return;
    }
    const layers = [this._createLayer([take.buffer])];
    if (this._trackIdsToStopAfterTake.delete(trackId)) {
      this._updateTrack(trackId, (track) => ({
        ...track,
        state: 'stopped',
        layers,
        redoLayers: [],
      }));
    } else {
      this._updateTrack(trackId, (track) => ({
        ...track,
        state: 'playing',
        layers,
        redoLayers: [],
      }));
      this._engine.playTrack(trackId, layers, masterLoop);
      if (shouldOverdub) {
        // Straight on from the loop's end, so nothing played across it is lost.
        this._startOverdub(trackId, take.startFrame + take.buffer.length);
      }
    }
    this._syncMetronome();
  }

  private _createEmptyTracks(): Track[] {
    return Array.from({ length: TRACK_COUNT }, (_, index) => ({
      trackId: index + 1,
      state: 'empty',
      layers: [],
      redoLayers: [],
      volume: DEFAULT_TRACK_VOLUME,
    }));
  }

  private _createLayer(buffers: AudioBuffer[]): Layer {
    return { layerId: ++this._lastLayerId, buffers };
  }

  private _discardPass(trackId: number): void {
    const pass = this._trackIdToPass.get(trackId);
    if (!pass) {
      return;
    }
    this._trackIdToPass.delete(trackId);
    this._engine.cancelRecording(pass.takeId);
    this._engine.removeLayer(trackId, pass.layerId);
  }

  private _discardTakes(): void {
    const takeTrackIds = [...this._trackIdToTake.keys()];
    const passTrackIds = [...this._trackIdToPass.keys()];
    if (takeTrackIds.length === 0 && passTrackIds.length === 0) {
      return;
    }
    for (const trackId of takeTrackIds) {
      this._cancelTake(trackId);
      this._updateTrack(trackId, (track) => ({
        ...track,
        state: track.layers.length > 0 ? 'playing' : 'empty',
      }));
    }
    for (const trackId of passTrackIds) {
      this._discardPass(trackId);
      this._updateTrack(trackId, (track) =>
        track.state === 'overdubbing' ? { ...track, state: 'playing' } : track,
      );
    }
    this._resetMasterLoopIfAllEmpty();
    this._notice.set(RECORDING_DISCARDED_NOTICE);
    this._syncMetronome();
  }

  private _endOverdub(trackId: number): void {
    const pass = this._trackIdToPass.get(trackId);
    if (!pass || pass.isEnding) {
      return;
    }
    pass.isEnding = true;
    // Pulls the current segment's end in to now; it then commits the pass.
    void this._engine.stopRecording(pass.takeId).catch(() => undefined);
    this._updateTrack(trackId, (track) => ({ ...track, state: 'playing' }));
  }

  private async _finishMasterTake(trackId: number): Promise<void> {
    const trackTake = this._trackIdToTake.get(trackId);
    if (!trackTake || this._finishingTrackIds.has(trackId)) {
      return;
    }
    this._finishingTrackIds.add(trackId);

    try {
      const take = await this._engine.stopRecording(trackTake.takeId);
      if (this._isCurrentTake(trackId, trackTake.takeId)) {
        // The first take defines the loop: its start frame is the phase anchor every
        // later playback is aligned to, and its length is the master length.
        this._masterLoop.set({ anchorFrame: take.startFrame, lengthFrames: take.buffer.length });
        this._completeTake(trackId, take);
      }
    } catch {
      this._abandonFailedTake(trackId, trackTake.takeId);
    } finally {
      this._finishingTrackIds.delete(trackId);
    }
  }

  /** The count before the next waiting cycle take, once it is a bar or less away. */
  private _getCountIn(audibleFrame: number, grid: LoopGrid): CountIn | null {
    let startFrame = Infinity;
    let trackIds: number[] = [];
    for (const [trackId, trackTake] of this._trackIdToTake) {
      const takeStart = trackTake.startFrame;
      if (takeStart === undefined || takeStart <= audibleFrame || takeStart > startFrame) {
        continue;
      }
      trackIds = takeStart < startFrame ? [trackId] : [...trackIds, trackId];
      startFrame = takeStart;
    }
    const framesLeft = startFrame - audibleFrame;
    if (trackIds.length === 0 || framesLeft > grid.barFrames) {
      return null;
    }
    const beatFrames = grid.barFrames / grid.beatsPerBar;
    const beatsLeft = Math.min(grid.beatsPerBar, Math.max(1, Math.ceil(framesLeft / beatFrames)));
    return { trackIds, beatsLeft };
  }

  private _getTrack(trackId: number): Track | undefined {
    return this._tracks().find((track) => track.trackId === trackId);
  }

  private _isCurrentPass(trackId: number, pass: OverdubPass): boolean {
    return this._trackIdToPass.get(trackId) === pass;
  }

  private _isCurrentTake(trackId: number, takeId: number): boolean {
    return this._trackIdToTake.get(trackId)?.takeId === takeId;
  }

  /** The fixed-length take that makes a tempo-mode loop, before any track has audio. */
  private _isRecordingFirstTempoLoop(): boolean {
    return (
      this._masterLoop()?.grid !== undefined &&
      this._tracks().every((track) => track.layers.length === 0)
    );
  }

  private _markRecordingStarted(takeId: number): void {
    for (const [trackId, trackTake] of this._trackIdToTake) {
      if (trackTake.takeId === takeId && this._getTrack(trackId)?.state === 'armed') {
        this._updateTrack(trackId, (track) => ({ ...track, state: 'recording' }));
        if (this._masterLoop()?.grid) {
          this._notice.set(`Track ${trackId} is recording.`);
        }
      }
    }
    this._clearCountIn(takeId);
    this._syncMetronome();
  }

  private async _recordCycle(
    trackId: number,
    startFrame: number,
    masterLoop: MasterLoop,
  ): Promise<void> {
    const takeId = this._engine.startRecording(startFrame);
    this._trackIdToTake.set(trackId, { takeId, kind: 'cycle', startFrame });
    this._updateTrack(trackId, (track) => ({ ...track, state: 'armed' }));

    try {
      // The stop frame is known up front, so the worklet records exactly one cycle.
      const take = await this._engine.stopRecording(takeId, startFrame + masterLoop.lengthFrames);
      if (this._isCurrentTake(trackId, takeId)) {
        this._completeTake(trackId, take);
      }
    } catch {
      this._abandonFailedTake(trackId, takeId);
    }
  }

  /** Records from `startFrame` to the next loop boundary, then chains the next segment. */
  private async _recordSegment(
    trackId: number,
    pass: OverdubPass,
    startFrame: number,
  ): Promise<void> {
    const masterLoop = this._masterLoop();
    if (!masterLoop) {
      return;
    }
    const isFirstSegment = pass.segments.length === 0;
    const takeId = this._engine.startRecording(startFrame, 'segment');
    pass.takeId = takeId;

    try {
      const take = await this._engine.stopRecording(
        takeId,
        this._loopTiming.getNextLoopBoundaryFrame(startFrame + 1, masterLoop),
      );
      if (!this._isCurrentPass(trackId, pass) || pass.takeId !== takeId) {
        return;
      }
      const segment = this._engine.createLayerSegment(take, masterLoop, {
        fadeIn: isFirstSegment,
        fadeOut: pass.isEnding,
      });
      pass.segments.push(segment);
      this._engine.addLayerBuffers(trackId, pass.layerId, [segment]);

      if (pass.isEnding) {
        this._commitPass(trackId, pass);
      } else {
        // The next segment starts on exactly the frame this one ended, so there is no gap.
        void this._recordSegment(trackId, pass, take.startFrame + take.buffer.length);
      }
    } catch {
      // Ending an overdub right on a boundary can leave the last segment empty.
      if (this._isCurrentPass(trackId, pass) && pass.takeId === takeId && pass.isEnding) {
        this._commitPass(trackId, pass);
      }
    }
  }

  private _resetMasterLoopIfAllEmpty(): void {
    if (this._tracks().every((track) => track.state === 'empty')) {
      this._masterLoop.set(null);
      this._unmuteLoops();
    }
  }

  /**
   * From the loop start, in time with the other tracks: at the next boundary if anything
   * else is active, otherwise right away (and the loop's start moves to now).
   */
  private _restartTrack(track: Track): void {
    const masterLoop = this._masterLoop();
    if (!masterLoop || track.layers.length === 0) {
      return;
    }
    const startFrame = this._engine.getPlaybackStartFrame();
    if (this.isAnyTrackActive()) {
      this._engine.playTrack(
        track.trackId,
        track.layers,
        masterLoop,
        this._loopTiming.getNextLoopBoundaryFrame(startFrame, masterLoop),
      );
    } else {
      const reanchoredLoop = { ...masterLoop, anchorFrame: startFrame };
      this._masterLoop.set(reanchoredLoop);
      this._engine.playTrack(track.trackId, track.layers, reanchoredLoop, startFrame);
    }
    this._updateTrack(track.trackId, (current) => ({ ...current, state: 'playing' }));
  }

  private _startOverdub(trackId: number, startFrame = this._engine.getCurrentFrame()): void {
    if (!this._engine.isInputConnected()) {
      this._notice.set(NO_INPUT_NOTICE);
      return;
    }
    // A pass that's still finishing must commit before the next one can start.
    if (!this._masterLoop() || this._trackIdToPass.has(trackId)) {
      return;
    }
    const pass: OverdubPass = {
      layerId: ++this._lastLayerId,
      takeId: 0,
      segments: [],
      isEnding: false,
      shouldUndoAfterCommit: false,
    };
    this._trackIdToPass.set(trackId, pass);
    this._updateTrack(trackId, (track) => ({ ...track, state: 'overdubbing' }));
    void this._recordSegment(trackId, pass, startFrame);
  }

  private _startRecording(trackId: number): void {
    if (!this._engine.isInputConnected()) {
      this._notice.set(NO_INPUT_NOTICE);
      return;
    }

    // Only one take can define the loop; other tracks wait for it to finish.
    if (
      this._trackIdToTake.size > 0 &&
      this._tracks().every((track) => track.layers.length === 0)
    ) {
      return;
    }
    const masterLoop = this._masterLoop();
    const isTempoLoop = masterLoop
      ? masterLoop.grid !== undefined
      : this._tempo.preferences().isEnabled;
    if (isTempoLoop && !this.isAnyTrackActive()) {
      this._startTempoLoop(trackId, masterLoop);
      return;
    }
    if (masterLoop === null) {
      const takeId = this._engine.startRecording();
      this._trackIdToTake.set(trackId, { takeId, kind: 'master' });
      this._updateTrack(trackId, (track) => ({ ...track, state: 'recording' }));
      return;
    }

    const nowFrame = this._engine.getCurrentFrame();
    if (this.isAnyTrackActive()) {
      // Never before the loop's first beat, which a count-in can still be leading up to.
      void this._recordCycle(
        trackId,
        this._loopTiming.getNextLoopBoundaryFrame(
          Math.max(nowFrame, masterLoop.anchorFrame),
          masterLoop,
        ),
        masterLoop,
      );
    } else {
      // Nothing is audible, so waiting for an invisible boundary would just feel laggy:
      // record now and move the loop's start to this moment. The length never changes.
      const reanchoredLoop = { ...masterLoop, anchorFrame: nowFrame };
      this._masterLoop.set(reanchoredLoop);
      void this._recordCycle(trackId, nowFrame, reanchoredLoop);
    }
  }

  /**
   * Starts a tempo-mode loop from silence: a new one at the current settings, or the
   * existing one again with a new start. After the count-in (if it's on), it records
   * exactly the loop's length, starting on beat 1.
   */
  private _startTempoLoop(trackId: number, existingLoop: MasterLoop | null): void {
    const grid = existingLoop?.grid ?? this._tempo.createGrid(this._engine.getSampleRate());
    const lengthFrames = existingLoop?.lengthFrames ?? grid.bars * grid.barFrames;
    const isCountInEnabled = this._tempo.preferences().isCountInEnabled;
    // Scheduled ahead, so the first click (or recorded beat 1) is never late.
    const countInFrame = this._engine.getPlaybackStartFrame();
    const startFrame = isCountInEnabled ? countInFrame + grid.barFrames : countInFrame;
    const masterLoop: MasterLoop = { anchorFrame: startFrame, lengthFrames, grid };
    this._masterLoop.set(masterLoop);
    void this._recordCycle(trackId, startFrame, masterLoop);
    const takeId = this._trackIdToTake.get(trackId)?.takeId;
    if (isCountInEnabled && takeId !== undefined) {
      this._countIn = { takeId, startFrame: countInFrame, endFrame: startFrame };
      this._notice.set(`Count-in: track ${trackId} records after one bar.`);
    }
  }

  /**
   * Starts, keeps or stops the click to match the looper. With Click on, it runs while
   * any track is active in a tempo-mode loop; with it off, only through a count-in.
   */
  private _syncMetronome(): void {
    const masterLoop = this._masterLoop();
    const grid = masterLoop?.grid;
    if (!masterLoop || !grid) {
      this._engine.stopMetronome();
      return;
    }
    const countIn = this._countIn;
    if (this._tempo.preferences().isClickEnabled && this.isAnyTrackActive()) {
      this._engine.startMetronome(masterLoop, grid, countIn?.startFrame);
    } else if (countIn) {
      this._engine.startMetronome(masterLoop, grid, countIn.startFrame, countIn.endFrame);
    } else {
      this._engine.stopMetronome();
    }
  }

  private _undoTrack(trackId: number): void {
    const track = this._getTrack(trackId);
    const layer = track?.layers.at(-1);
    if (!track || !layer || track.layers.length <= 1) {
      return;
    }
    this._updateTrack(trackId, (current) => ({
      ...current,
      layers: current.layers.slice(0, -1),
      redoLayers: [...current.redoLayers, layer],
    }));
    this._engine.removeLayer(trackId, layer.layerId);
  }

  // A fresh start never begins silent.
  private _unmuteLoops(): void {
    if (this.areLoopsMuted()) {
      this._engine.setLoopsMuted(false);
    }
  }

  private _updateTrack(trackId: number, update: (track: Track) => Track): void {
    this._tracks.update((tracks) =>
      tracks.map((track) => (track.trackId === trackId ? update(track) : track)),
    );
  }
}
