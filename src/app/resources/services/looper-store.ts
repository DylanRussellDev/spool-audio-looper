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
import { Layer, MasterLoop, OverdubPass, Track, TrackTake } from '@resources/interfaces/track';
import { FootswitchAction } from '@resources/models/track';

import { AudioEngine } from './audio-engine';
import { LoopTiming } from './loop-timing';

/**
 * Looper rules: the per-track state machine, layers, undo/redo and master loop length.
 * Holds no audio nodes; every sound-producing step is delegated to AudioEngine.
 */
@Service()
export class LooperStore {
  /* --- INJECTIONS --- */

  private readonly _engine = inject(AudioEngine);
  private readonly _loopTiming = inject(LoopTiming);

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

  public get tracks() {
    return this._tracks.asReadonly();
  }

  private readonly _finishingTrackIds = new Set<number>();
  private _lastLayerId = 0;

  private readonly _lastTouchedTrack = computed(() =>
    this._tracks().find((track) => track.trackId === this._lastTouchedTrackId()),
  );

  private readonly _lastTouchedTrackId = signal<number | null>(null);
  private readonly _masterLoop = signal<MasterLoop | null>(null);
  private readonly _notice = signal('');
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

  /* --- PRIVATE METHODS --- */

  private _abandonFailedTake(trackId: number, takeId: number): void {
    if (!this._isCurrentTake(trackId, takeId)) {
      return;
    }
    this._trackIdToTake.delete(trackId);
    this._trackIdsToStopAfterTake.delete(trackId);
    this._updateTrack(trackId, (track) => ({ ...track, state: 'empty' }));
    this._resetMasterLoopIfAllEmpty();
  }

  private _cancelTake(trackId: number): void {
    const trackTake = this._trackIdToTake.get(trackId);
    this._trackIdToTake.delete(trackId);
    this._finishingTrackIds.delete(trackId);
    this._trackIdsToStopAfterTake.delete(trackId);
    if (trackTake) {
      this._engine.cancelRecording(trackTake.takeId);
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

  private _completeTake(trackId: number, buffer: AudioBuffer): void {
    this._trackIdToTake.delete(trackId);
    const masterLoop = this._masterLoop();
    if (!masterLoop) {
      return;
    }
    const layers = [this._createLayer([buffer])];
    if (this._trackIdsToStopAfterTake.delete(trackId)) {
      this._updateTrack(trackId, (track) => ({
        ...track,
        state: 'stopped',
        layers,
        redoLayers: [],
      }));
      return;
    }
    this._updateTrack(trackId, (track) => ({ ...track, state: 'playing', layers, redoLayers: [] }));
    this._engine.playTrack(trackId, layers, masterLoop);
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
        this._completeTake(trackId, take.buffer);
      }
    } catch {
      this._abandonFailedTake(trackId, trackTake.takeId);
    } finally {
      this._finishingTrackIds.delete(trackId);
    }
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

  private _markRecordingStarted(takeId: number): void {
    for (const [trackId, trackTake] of this._trackIdToTake) {
      if (trackTake.takeId === takeId && this._getTrack(trackId)?.state === 'armed') {
        this._updateTrack(trackId, (track) => ({ ...track, state: 'recording' }));
      }
    }
  }

  private async _recordCycle(
    trackId: number,
    startFrame: number,
    masterLoop: MasterLoop,
  ): Promise<void> {
    const takeId = this._engine.startRecording(startFrame);
    this._trackIdToTake.set(trackId, { takeId, kind: 'cycle' });
    this._updateTrack(trackId, (track) => ({ ...track, state: 'armed' }));

    try {
      // The stop frame is known up front, so the worklet records exactly one cycle.
      const take = await this._engine.stopRecording(takeId, startFrame + masterLoop.lengthFrames);
      if (this._isCurrentTake(trackId, takeId)) {
        this._completeTake(trackId, take.buffer);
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

  private _startOverdub(trackId: number): void {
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
    void this._recordSegment(trackId, pass, this._engine.getCurrentFrame());
  }

  private _startRecording(trackId: number): void {
    if (!this._engine.isInputConnected()) {
      this._notice.set(NO_INPUT_NOTICE);
      return;
    }

    const masterLoop = this._masterLoop();
    if (masterLoop === null) {
      // Only one take can define the master length; other tracks wait for it to finish.
      if (this._trackIdToTake.size > 0) {
        return;
      }
      const takeId = this._engine.startRecording();
      this._trackIdToTake.set(trackId, { takeId, kind: 'master' });
      this._updateTrack(trackId, (track) => ({ ...track, state: 'recording' }));
      return;
    }

    const nowFrame = this._engine.getCurrentFrame();
    if (this.isAnyTrackActive()) {
      void this._recordCycle(
        trackId,
        this._loopTiming.getNextLoopBoundaryFrame(nowFrame, masterLoop),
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
