import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { CALIBRATION_FAILURE_MESSAGES } from '@resources/constants/latency-calibration';
import { CalibrationError } from '@resources/models/latency-calibration';
import { FakeAudioEngine } from '@resources/services/audio-engine.testing';
import { LooperStore } from '@resources/services/looper-store';

import { SetupDialog } from './setup-dialog';

describe('SetupDialog', () => {
  let engine: FakeAudioEngine;
  let fixture: ComponentFixture<SetupDialog>;
  let element: HTMLElement;
  let setup: SetupDialog;

  const getDialog = () => element.querySelector('dialog')!;
  const getCalibrateButton = () => element.querySelector<HTMLButtonElement>('.calibrate-button')!;
  const getStatus = () => element.querySelector('.calibration-status')!.textContent!.trim();
  const pressEscape = () => {
    const event = new Event('cancel', { cancelable: true });
    getDialog().dispatchEvent(event);
    return event;
  };

  beforeEach(async () => {
    engine = new FakeAudioEngine();

    await TestBed.configureTestingModule({
      imports: [SetupDialog],
      providers: [provideZonelessChangeDetection(), FakeAudioEngine.createProvider(engine)],
    }).compileComponents();

    fixture = TestBed.createComponent(SetupDialog);
    element = fixture.nativeElement;
    setup = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('is a modal dialog named Setup, holding the gate and latency settings', () => {
    const dialog = getDialog();

    expect(dialog.getAttribute('aria-labelledby')).toBe('setup-heading');
    expect(element.querySelector('#setup-heading')!.textContent).toBe('Setup');
    expect(dialog.querySelector('#gate-threshold')).not.toBeNull();
    expect(dialog.querySelector('#latency-offset')).not.toBeNull();
  });

  it('opens, closes and toggles', () => {
    setup.open();
    expect(getDialog().open).toBe(true);
    expect(setup.isOpen()).toBe(true);

    element.querySelector<HTMLButtonElement>('.close-button')!.click();
    expect(getDialog().open).toBe(false);
    expect(setup.isOpen()).toBe(false);

    setup.toggle();
    expect(setup.isOpen()).toBe(true);
    setup.toggle();
    expect(setup.isOpen()).toBe(false);
  });

  it('keeps the long explanations behind info buttons', () => {
    const tips = element.querySelectorAll('app-info-tip button');

    expect([...tips].map((tip) => tip.getAttribute('aria-label'))).toEqual([
      'About the noise gate',
      'About Detect noise',
      'About latency compensation',
      'About Calibrate',
    ]);
  });

  describe('Esc and closing during a measurement', () => {
    beforeEach(() => setup.open());

    it('lets Esc close the dialog when nothing is running', () => {
      expect(pressEscape().defaultPrevented).toBe(false);
    });

    it('cancels a running measurement on Esc and stays open', () => {
      engine.isDetectingNoise.set(true);

      expect(pressEscape().defaultPrevented).toBe(true);
      expect(engine.cancelCalibration).toHaveBeenCalledOnce();
      expect(engine.cancelNoiseDetection).toHaveBeenCalledOnce();
    });

    it('cancels anything left running when it closes', () => {
      setup.close();

      expect(engine.cancelCalibration).toHaveBeenCalledOnce();
      expect(engine.cancelNoiseDetection).toHaveBeenCalledOnce();
    });
  });

  describe('latency calibration', () => {
    it('measures, applies, and reports the latency', async () => {
      engine.calibrateLatency.mockResolvedValueOnce(23);
      getCalibrateButton().click();
      await fixture.whenStable();

      expect(engine.calibrateLatency).toHaveBeenCalledOnce();
      expect(getStatus()).toBe('Measured 23 ms round trip and applied it.');
    });

    it('explains a failed calibration', async () => {
      engine.calibrateLatency.mockRejectedValueOnce(new CalibrationError('no-signal'));
      getCalibrateButton().click();
      await fixture.whenStable();

      expect(getStatus()).toBe(CALIBRATION_FAILURE_MESSAGES['no-signal']);
    });

    it('turns into a cancel button while running', async () => {
      engine.isCalibrating.set(true);
      await fixture.whenStable();
      expect(getCalibrateButton().textContent).toContain('Cancel calibration');

      getCalibrateButton().click();

      expect(engine.cancelCalibration).toHaveBeenCalledOnce();
    });

    it('waits for recording to finish', async () => {
      TestBed.inject(LooperStore).tapTrack(1);
      await fixture.whenStable();

      expect(getCalibrateButton().disabled).toBe(true);
      expect(element.textContent).toContain('Finish recording to calibrate.');
    });

    it('is locked while detecting noise', async () => {
      engine.isDetectingNoise.set(true);
      await fixture.whenStable();

      expect(getCalibrateButton().disabled).toBe(true);
    });

    it('applies a typed latency', () => {
      const latency = element.querySelector<HTMLInputElement>('#latency-offset')!;
      latency.value = '42';
      latency.dispatchEvent(new Event('change'));

      expect(engine.setLatencyOffset).toHaveBeenCalledWith(42);
    });
  });

  it('says the settings wait for audio before it starts', async () => {
    engine.status.set('idle');
    await fixture.whenStable();

    expect(element.textContent).toContain('Enable audio to change these settings.');
    expect(element.querySelector<HTMLInputElement>('#latency-offset')!.disabled).toBe(true);
  });
});
