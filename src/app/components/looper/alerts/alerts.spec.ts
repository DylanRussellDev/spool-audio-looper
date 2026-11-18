import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AUDIO_ERROR_MESSAGES } from '@resources/constants/audio-error';
import { FakeAudioEngine } from '@resources/services/audio-engine.testing';

import { Alerts } from './alerts';

describe('Alerts', () => {
  let engine: FakeAudioEngine;
  let fixture: ComponentFixture<Alerts>;
  let element: HTMLElement;

  beforeEach(async () => {
    engine = new FakeAudioEngine();

    await TestBed.configureTestingModule({
      imports: [Alerts],
      providers: [provideZonelessChangeDetection(), FakeAudioEngine.createProvider(engine)],
    }).compileComponents();

    fixture = TestBed.createComponent(Alerts);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('keeps its live regions in the page, empty, when all is well', () => {
    const regions = element.querySelectorAll('[role="alert"]');

    expect(regions).toHaveLength(2);
    expect(element.textContent!.trim()).toBe('');
  });

  it('shows an audio error with a retry when the input is missing', async () => {
    engine.error.set('permission-denied');
    engine.isInputConnected.set(false);
    await fixture.whenStable();

    const alert = element.querySelector('.error')!;
    expect(alert.textContent).toContain(AUDIO_ERROR_MESSAGES['permission-denied']);

    alert.querySelector('button')!.click();
    expect(engine.reconnectInput).toHaveBeenCalledOnce();
  });

  it('offers to resume suspended audio', async () => {
    engine.isSuspended.set(true);
    await fixture.whenStable();

    const alert = element.querySelector('.suspended')!;
    expect(alert.textContent).toContain('Audio was paused');

    alert.querySelector('button')!.click();
    expect(engine.resumeAudio).toHaveBeenCalledOnce();
  });

  it('warns about feedback when a built-in mic is selected', async () => {
    engine.isBuiltInMicSelected.set(true);
    await fixture.whenStable();

    expect(element.querySelector('.warning')!.textContent).toContain('Built-in mic');
  });
});
