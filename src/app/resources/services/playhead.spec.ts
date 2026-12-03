import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FakeAudioEngine } from './audio-engine.testing';
import { LooperStore } from './looper-store';
import { Playhead } from './playhead';

describe('Playhead', () => {
  let engine: FakeAudioEngine;
  let frameCallbacks: FrameRequestCallback[];
  let playhead: Playhead;
  let store: LooperStore;

  const runFrame = () => frameCallbacks.splice(0).forEach((callback) => callback(0));

  beforeEach(() => {
    localStorage.clear();
    frameCallbacks = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameCallbacks.push(callback);
      return frameCallbacks.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    engine = new FakeAudioEngine();
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), FakeAudioEngine.createProvider(engine)],
    });
    store = TestBed.inject(LooperStore);
    playhead = TestBed.inject(Playhead);
  });

  afterEach(() => vi.restoreAllMocks());

  it('reads the store every animation frame', () => {
    const getPlayhead = vi.spyOn(store, 'getPlayhead');
    runFrame();
    runFrame();

    expect(getPlayhead).toHaveBeenCalledTimes(2);
    expect(playhead.state().progress).toBeNull();
  });

  it('changes the count-in only when the beat changes', () => {
    store.updateTempo({ isEnabled: true, isCountInEnabled: true });
    store.pressFootswitch(1, 'tap');
    engine.currentFrame = 1000 + 30_000;
    runFrame();
    const first = playhead.countIn();
    expect(first).toEqual({ trackIds: [1], beatsLeft: 3 });

    engine.currentFrame += 100;
    runFrame();
    expect(playhead.countIn()).toBe(first);

    engine.currentFrame += 24_000;
    runFrame();
    expect(playhead.countIn()?.beatsLeft).toBe(2);
  });

  it('stops reading the clock when destroyed', () => {
    TestBed.resetTestingModule();

    expect(window.cancelAnimationFrame).toHaveBeenCalled();
  });
});
