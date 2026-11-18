import { expect, test } from '@playwright/test';

import { Pedal } from './support/pedal';

test.describe('Setup dialog', () => {
  let pedal: Pedal;

  test.beforeEach(async ({ page }) => {
    pedal = await Pedal.open(page);
    await pedal.enableAudio();
  });

  test('keeps the gate and latency settings out of the way until opened', async () => {
    await expect(pedal.gateThreshold).toBeHidden();
    await expect(pedal.calibrateButton).toBeHidden();
    await expect(pedal.inputDevice).toBeVisible();
    await expect(pedal.inputMeter).toBeVisible();

    await pedal.openSetup();
    await expect(pedal.gateThreshold).toBeVisible();
    await expect(pedal.latencyOffset).toBeVisible();

    await pedal.closeSetup();
    await expect(pedal.setupButton).toBeFocused();
  });

  test('opens with I and closes with Esc', async ({ page }) => {
    await page.locator('h1').click();

    await pedal.pressKey('i');
    await expect(pedal.setupDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(pedal.setupDialog).toBeHidden();

    await pedal.pressKey('i');
    await pedal.pressKey('i');
    await expect(pedal.setupDialog).toBeHidden();
  });

  test('keeps focus and track keys off the pedal while open', async ({ page }) => {
    await pedal.openSetup();

    // Tabbing past the last control goes to the browser's own UI (the page body), never
    // to the inert pedal behind the dialog.
    for (let press = 0; press < 12; press++) {
      await page.keyboard.press('Tab');
      const isOnPedal = await page.evaluate(() => {
        const focused = document.activeElement;
        return focused !== null && focused !== document.body && !focused.closest('dialog');
      });
      expect(isOnPedal).toBe(false);
    }

    await page.getByRole('button', { name: 'Close' }).focus();
    await pedal.pressKey('1');
    await pedal.expectState(1, 'empty');
  });

  test('explains settings in info popovers', async ({ page }) => {
    await pedal.openSetup();
    await page.getByRole('button', { name: 'About the noise gate' }).click();

    await expect(page.getByRole('note', { name: 'About the noise gate' })).toBeVisible();
  });
});

test.describe('closing during a measurement', () => {
  test('cancels it and leaves the gate alone', async ({ page }) => {
    // Chrome's fake mic beeps loudly; a quiet tone lets detection run its full 2 s.
    const pedal = await Pedal.open(page, { syntheticInputDb: -50 });
    await pedal.enableAudio();
    await pedal.openSetup();
    await pedal.detectNoiseButton.click();
    await expect(pedal.footswitch(1)).toBeDisabled();

    await pedal.closeSetup();

    await expect(pedal.footswitch(1)).toBeEnabled();
    await pedal.openSetup();
    await expect(pedal.noiseDetectionStatus).toHaveText(
      'Noise detection cancelled. The gate was not changed.',
    );
    await expect(pedal.gateThreshold).toHaveValue('-81');
  });
});
