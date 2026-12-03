import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FakeAudioEngine } from '@resources/services/audio-engine.testing';
import { LooperStore } from '@resources/services/looper-store';

import { LooperPage } from './looper-page';

describe('LooperPage', () => {
  let engine: FakeAudioEngine;
  let fixture: ComponentFixture<LooperPage>;
  let element: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    engine = new FakeAudioEngine();
    engine.status.set('idle');

    await TestBed.configureTestingModule({
      imports: [LooperPage],
      providers: [provideZonelessChangeDetection(), FakeAudioEngine.createProvider(engine)],
    }).compileComponents();

    fixture = TestBed.createComponent(LooperPage);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('shows the logo as the page heading, named Spool', () => {
    const logo = element.querySelector<HTMLImageElement>('h1 img')!;

    expect(logo.alt).toBe('Spool');
    expect(logo.getAttribute('src')).toContain('assets/images/logo-icon.webp');
  });

  it('puts the settings gear in the header, usable before audio starts', () => {
    const gear = element.querySelector<HTMLButtonElement>('.header app-settings-menu button')!;

    expect(gear.getAttribute('aria-label')).toBe('Display settings');
    expect(gear.disabled).toBe(false);
  });

  it('asks for a gesture to start audio', () => {
    const button = element.querySelector<HTMLButtonElement>('.start-button')!;
    button.click();

    expect(engine.start).toHaveBeenCalledOnce();
  });

  it('hides the start prompt and enables the footswitch once audio runs', async () => {
    engine.status.set('running');
    await fixture.whenStable();

    expect(element.querySelector('.start-button')).toBeNull();
    expect(element.querySelector<HTMLButtonElement>('.footswitch')!.disabled).toBe(false);
  });

  it('records when the footswitch is tapped', async () => {
    engine.status.set('running');
    await fixture.whenStable();

    const footswitch = element.querySelector<HTMLButtonElement>('.footswitch')!;
    footswitch.dispatchEvent(new MouseEvent('pointerdown', { button: 0 }));
    footswitch.dispatchEvent(new MouseEvent('pointerup'));
    await fixture.whenStable();

    expect(engine.startRecording).toHaveBeenCalledOnce();
    expect(footswitch.dataset['state']).toBe('recording');
  });

  it('shows four footswitches, each with a volume control', () => {
    expect(element.querySelectorAll('app-footswitch')).toHaveLength(4);
    expect(element.querySelectorAll('.tracks app-knob input[type="range"]')).toHaveLength(4);
  });

  it('marks the touched track as selected for undo and redo', async () => {
    engine.status.set('running');
    await fixture.whenStable();
    const [undo, redo] = Array.from(element.querySelectorAll<HTMLButtonElement>('.control-button'));
    expect(undo!.disabled).toBe(true);
    expect(redo!.disabled).toBe(true);
    expect(element.querySelector('.history-target')!.textContent).toContain('Touch a track');

    const footswitch = element.querySelectorAll<HTMLButtonElement>('.footswitch')[2]!;
    footswitch.dispatchEvent(new MouseEvent('pointerdown', { button: 0 }));
    footswitch.dispatchEvent(new MouseEvent('pointerup'));
    await fixture.whenStable();

    expect(element.querySelector('.history-target')!.textContent).toContain('Track 3');
    expect(footswitch.classList).toContain('is-selected');
  });

  it('sends volume changes to the engine', async () => {
    engine.status.set('running');
    await fixture.whenStable();

    const slider = element.querySelector<HTMLInputElement>('#track-volume-2')!;
    slider.value = '0.3';
    slider.dispatchEvent(new Event('input'));

    expect(engine.setTrackVolume).toHaveBeenCalledWith(2, 0.3);
  });

  it('stops every track after a confirmed Master Reset', async () => {
    engine.status.set('running');
    await fixture.whenStable();

    const reset = element.querySelector<HTMLButtonElement>('.master-reset')!;
    reset.click();
    expect(engine.stopTrack).not.toHaveBeenCalled();
    reset.click();

    expect(engine.stopTrack).toHaveBeenCalledTimes(4);
  });

  describe('keyboard and failures', () => {
    beforeEach(async () => {
      engine.status.set('running');
      await fixture.whenStable();
    });

    const pressKey = (key: string, target: Element = document.body, init: KeyboardEventInit = {}) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));

    it('undoes with Z and redoes with Y, except in form controls or with modifiers', () => {
      const store = TestBed.inject(LooperStore);
      const undo = vi.spyOn(store, 'undo');
      const redo = vi.spyOn(store, 'redo');

      pressKey('z');
      pressKey('Y');
      pressKey('z', element.querySelector('#input-device')!);
      pressKey('z', document.body, { ctrlKey: true });
      pressKey('z', document.body, { repeat: true });

      expect(undo).toHaveBeenCalledOnce();
      expect(redo).toHaveBeenCalledOnce();
    });

    it('mutes all loops with the button or M, and lights the button', async () => {
      const button = element.querySelector<HTMLButtonElement>('.mute-button')!;
      expect(button.textContent).toContain('Mute all');

      button.click();
      await fixture.whenStable();
      expect(engine.areLoopsMuted()).toBe(true);
      expect(button.textContent).toContain('Unmute all');
      expect(button.classList).toContain('is-active');

      pressKey('m');
      await fixture.whenStable();
      expect(engine.areLoopsMuted()).toBe(false);
      pressKey('M', element.querySelector('#input-device')!);
      expect(engine.areLoopsMuted()).toBe(false);
    });

    it('turns the click on and off with C in tempo mode, even before audio starts', async () => {
      engine.status.set('idle');
      const store = TestBed.inject(LooperStore);
      store.updateTempo({ isEnabled: true });
      await fixture.whenStable();

      pressKey('c');
      expect(store.tempo().isClickEnabled).toBe(true);
      pressKey('C', element.querySelector('#tempo-bpm')!);
      expect(store.tempo().isClickEnabled).toBe(true);
      pressKey('C');
      expect(store.tempo().isClickEnabled).toBe(false);
    });

    it('lists C in the shortcuts', () => {
      expect(element.querySelector('.shortcut-list')!.textContent).toContain('tempo mode click');
    });

    it('counts down on a waiting footswitch', async () => {
      const store = TestBed.inject(LooperStore);
      store.updateTempo({ isEnabled: true, isCountInEnabled: true });
      store.pressFootswitch(2, 'tap');
      engine.currentFrame = 1000 + 96_000 - 10;
      // The playhead reads the clock each animation frame.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await fixture.whenStable();

      const footswitch = element.querySelectorAll('app-footswitch')[1]!;
      expect(footswitch.querySelector('.count-in')?.textContent?.trim()).toBe('1');
    });

    it('opens and closes Setup with I, even before audio starts', async () => {
      engine.status.set('idle');
      await fixture.whenStable();
      const dialog = element.querySelector('dialog')!;

      pressKey('i');
      expect(dialog.open).toBe(true);

      // Typing in a field inside Setup doesn't close it, but I elsewhere in it does.
      pressKey('i', element.querySelector('#latency-offset')!);
      expect(dialog.open).toBe(true);
      pressKey('I', dialog);
      expect(dialog.open).toBe(false);
    });

    it('opens Setup from its header button', () => {
      element.querySelector<HTMLButtonElement>('.setup-button')!.click();

      expect(element.querySelector('dialog')!.open).toBe(true);
    });

    it('ignores track shortcuts while Setup is open', () => {
      const store = TestBed.inject(LooperStore);
      const tapTrack = vi.spyOn(store, 'tapTrack');

      pressKey('i');
      pressKey('1', element.querySelector('dialog')!);

      expect(tapTrack).not.toHaveBeenCalled();
    });

    it('gives each footswitch its number key', () => {
      const keys = Array.from(element.querySelectorAll('.footswitch')).map((footswitch) =>
        footswitch.getAttribute('aria-keyshortcuts'),
      );

      expect(keys).toEqual(['1', '2', '3', '4']);
    });

    it('offers to resume suspended audio and disables the footswitches meanwhile', async () => {
      engine.isSuspended.set(true);
      await fixture.whenStable();

      const alert = element.querySelector('.suspended')!;
      expect(alert.textContent).toContain('Audio was paused');
      expect(element.querySelector<HTMLButtonElement>('.footswitch')!.disabled).toBe(true);

      alert.querySelector('button')!.click();
      expect(engine.resumeAudio).toHaveBeenCalledOnce();
    });

    it('disables the footswitches while calibrating', async () => {
      engine.isCalibrating.set(true);
      await fixture.whenStable();

      expect(element.querySelector<HTMLButtonElement>('.footswitch')!.disabled).toBe(true);
    });
  });
});
