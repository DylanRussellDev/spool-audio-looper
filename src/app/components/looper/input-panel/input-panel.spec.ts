import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FakeAudioEngine } from '@resources/services/audio-engine.testing';

import { InputPanel } from './input-panel';

describe('InputPanel', () => {
  let engine: FakeAudioEngine;
  let fixture: ComponentFixture<InputPanel>;
  let element: HTMLElement;

  const getGain = () => element.querySelector<HTMLInputElement>('#input-gain')!;

  beforeEach(async () => {
    engine = new FakeAudioEngine();
    engine.inputDevices.set([
      { deviceId: 'interface', label: 'Focusrite USB Audio' },
      { deviceId: 'laptop', label: 'Microphone Array' },
    ]);
    engine.selectedDeviceId.set('interface');

    await TestBed.configureTestingModule({
      imports: [InputPanel],
      providers: [provideZonelessChangeDetection(), FakeAudioEngine.createProvider(engine)],
    }).compileComponents();

    fixture = TestBed.createComponent(InputPanel);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('lists input devices with the selected one chosen', () => {
    const select = element.querySelector<HTMLSelectElement>('#input-device')!;

    expect(select.options).toHaveLength(2);
    expect(select.value).toBe('interface');
    expect(element.querySelector('label[for="input-device"]')!.textContent).toBe('Input device');
  });

  it('switches device when a new one is chosen', () => {
    const select = element.querySelector<HTMLSelectElement>('#input-device')!;
    select.value = 'laptop';
    select.dispatchEvent(new Event('change'));

    expect(engine.selectDevice).toHaveBeenCalledWith('laptop');
  });

  it('offers Enable audio instead of the controls until audio runs', async () => {
    engine.status.set('idle');
    await fixture.whenStable();

    const button = element.querySelector<HTMLButtonElement>('.start-button')!;
    expect(button.textContent).toContain('Enable audio');
    expect(element.querySelector('#input-device')).toBeNull();

    button.click();
    expect(engine.start).toHaveBeenCalledOnce();

    engine.status.set('starting');
    await fixture.whenStable();
    expect(button.textContent).toContain('Starting');
    expect(button.disabled).toBe(true);
  });

  it('turns the gain with a knob that goes up to 200%', () => {
    const gain = getGain();
    expect(gain.max).toBe('2');
    expect(element.querySelector('label[for="input-gain"]')!.textContent).toContain('Gain');

    gain.value = '1.5';
    gain.dispatchEvent(new Event('input'));

    expect(engine.setInputGain).toHaveBeenCalledWith(1.5);
  });

  it('forwards the monitor toggle to the engine', () => {
    const toggle = element.querySelector<HTMLInputElement>('input[role="switch"]')!;
    toggle.click();

    expect(engine.setMonitorEnabled).toHaveBeenCalledWith(false);
  });

  describe('noise gate', () => {
    const getMarker = () => element.querySelector<HTMLElement>('.marker');

    it('marks the threshold on the meter, after the input gain', async () => {
      expect(getMarker()).toBeNull();

      engine.gateThresholdDb.set(-48);
      engine.inputGain.set(2);
      await fixture.whenStable();

      // -48 dB plus 6 dB of gain sits at -42 dB: 0.3 of the way up a -60..0 dB meter.
      const position = Number(getMarker()!.style.getPropertyValue('--marker-position'));
      expect(position).toBeCloseTo(0.3, 2);
    });

    it('dims the meter while the gate is closed', async () => {
      engine.isGateOpen.set(false);
      await fixture.whenStable();
      expect(element.querySelector('meter')!.classList).not.toContain('is-dimmed');

      engine.gateThresholdDb.set(-48);
      await fixture.whenStable();
      expect(element.querySelector('meter')!.classList).toContain('is-dimmed');
    });

    it('locks the gain while detecting noise', async () => {
      engine.isDetectingNoise.set(true);
      await fixture.whenStable();

      expect(getGain().disabled).toBe(true);
    });
  });
});
