import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TEMPO_LOCKED_NOTE, TEMPO_STORAGE_KEY } from '@resources/constants/tempo';
import { FakeAudioEngine } from '@resources/services/audio-engine.testing';
import { LooperStore } from '@resources/services/looper-store';

import { TempoControls } from './tempo-controls';

describe('TempoControls', () => {
  let engine: FakeAudioEngine;
  let fixture: ComponentFixture<TempoControls>;
  let element: HTMLElement;
  let store: LooperStore;

  const query = <T extends Element>(selector: string) => element.querySelector<T>(selector)!;
  const getSwitch = (label: string) =>
    [...element.querySelectorAll('app-toggle-switch')]
      .find((toggle) => toggle.textContent?.trim() === label)!
      .querySelector('input')!;

  async function changeField(selector: string, value: string): Promise<void> {
    const field = query<HTMLInputElement | HTMLSelectElement>(selector);
    field.value = value;
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  async function turnOn(): Promise<void> {
    getSwitch('Tempo').click();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    localStorage.clear();
    engine = new FakeAudioEngine();
    await TestBed.configureTestingModule({
      imports: [TempoControls],
      providers: [provideZonelessChangeDetection(), FakeAudioEngine.createProvider(engine)],
    }).compileComponents();

    store = TestBed.inject(LooperStore);
    fixture = TestBed.createComponent(TempoControls);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('starts off, showing only the Tempo toggle', () => {
    expect(getSwitch('Tempo').checked).toBe(false);
    expect(element.querySelector('#tempo-bpm')).toBeNull();
  });

  it('reveals the settings at their defaults when turned on, and saves that', async () => {
    await turnOn();

    expect(query<HTMLInputElement>('#tempo-bpm').value).toBe('120');
    expect(query<HTMLSelectElement>('#tempo-signature').value).toBe('4/4');
    expect(query<HTMLInputElement>('#tempo-bars').value).toBe('4');
    expect(getSwitch('Count-in').checked).toBe(true);
    expect(getSwitch('Click').checked).toBe(false);
    expect(query<HTMLInputElement>('#click-volume').value).toBe('0.7');
    expect(JSON.parse(localStorage.getItem(TEMPO_STORAGE_KEY)!).isEnabled).toBe(true);
  });

  it('offers every time signature, labelled for screen readers', async () => {
    await turnOn();
    const options = [...query<HTMLSelectElement>('#tempo-signature').options];

    expect(options.map((option) => option.value)).toEqual([
      '2/4',
      '3/4',
      '4/4',
      '5/4',
      '6/8',
      '7/8',
      '12/8',
    ]);
    expect(query('label[for="tempo-signature"]').textContent).toContain('Time signature');
  });

  it('applies changes, snapping out-of-range numbers back into range', async () => {
    await turnOn();
    await changeField('#tempo-bpm', '96');
    await changeField('#tempo-signature', '6/8');
    await changeField('#tempo-bars', '50');

    expect(store.tempo()).toMatchObject({ bpm: 96, timeSignatureId: '6/8', bars: 32 });
    expect(query<HTMLInputElement>('#tempo-bars').value).toBe('32');

    await changeField('#tempo-bpm', '');
    expect(query<HTMLInputElement>('#tempo-bpm').value).toBe('96');
  });

  it('switches the count-in and click, and sets the click volume', async () => {
    await turnOn();
    getSwitch('Count-in').click();
    getSwitch('Click').click();
    const volume = query<HTMLInputElement>('#click-volume');
    volume.value = '0.4';
    volume.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(store.tempo()).toMatchObject({
      isCountInEnabled: false,
      isClickEnabled: true,
      clickVolume: 0.4,
    });
    expect(engine.setClickVolume).toHaveBeenLastCalledWith(0.4);
  });

  it('locks the loop settings while a track holds audio, and says why', async () => {
    await turnOn();
    store.pressFootswitch(1, 'tap');
    await fixture.whenStable();

    for (const selector of ['#tempo-bpm', '#tempo-signature', '#tempo-bars']) {
      const field = query<HTMLInputElement>(selector);
      expect(field.disabled).toBe(true);
      expect(field.getAttribute('aria-describedby')).toBe('tempo-locked-note');
    }
    expect(getSwitch('Tempo').disabled).toBe(true);
    expect(query('#tempo-locked-note').textContent).toContain(TEMPO_LOCKED_NOTE);
    expect(getSwitch('Count-in').disabled).toBe(false);
    expect(getSwitch('Click').disabled).toBe(false);
    expect(query<HTMLInputElement>('#click-volume').disabled).toBe(false);

    store.resetAll();
    await fixture.whenStable();
    expect(query<HTMLInputElement>('#tempo-bpm').disabled).toBe(false);
    expect(element.querySelector('#tempo-locked-note')).toBeNull();
  });

  it('warns in the click help that a microphone can pick it up', async () => {
    await turnOn();

    expect(query('app-info-tip').textContent).toContain('microphone');
  });
});
