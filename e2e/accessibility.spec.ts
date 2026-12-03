import { expect, test } from '@playwright/test';

import { Pedal } from './support/pedal';

// Longer than the app's 350 ms double-tap window, so the next tap on a track is a new tap.
const TAP_GAP_MS = 450;

// AXE scans of each screen state the player can reach, against WCAG 2.2 A and AA.
test.describe('accessibility', () => {
  test('the pedal before audio starts', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await expect(pedal.enableAudioButton).toBeVisible();

    await pedal.expectAccessible('before Enable audio');
  });

  test('the pedal at rest, then with tracks in every state', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await pedal.enableAudio();
    await pedal.expectAccessible('running, all tracks empty');

    await pedal.tap(1);
    await pedal.expectState(1, 'recording');
    await pedal.expectAccessible('first loop recording');
    await page.waitForTimeout(1500);
    await pedal.tap(1);
    await pedal.expectState(1, 'playing');
    await page.waitForTimeout(TAP_GAP_MS);

    await pedal.tap(2);
    await pedal.expectState(2, /armed|recording/);
    await pedal.tap(1);
    await pedal.expectState(1, 'overdubbing');
    await pedal.expectAccessible('overdubbing, with a second track waiting or recording');
    await page.waitForTimeout(TAP_GAP_MS);

    await pedal.tap(1);
    await pedal.expectState(1, 'playing');
    await pedal.expectState(2, 'playing', 5000);
    await pedal.doubleTap(2);
    await pedal.expectState(2, 'stopped');
    await pedal.muteButton.click();
    await pedal.masterResetButton.click();
    await pedal.expectAccessible('playing and stopped tracks, muted, Master Reset armed');
  });

  test('the shortcuts help and the settings menu', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await pedal.enableAudio();

    await page.getByRole('button', { name: 'Shortcuts' }).click();
    await expect(page.getByRole('note', { name: 'Shortcuts' })).toBeVisible();
    await pedal.expectAccessible('shortcuts help open');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Display settings' }).click();
    await expect(page.getByRole('group', { name: 'Accent color' })).toBeVisible();
    await pedal.expectAccessible('settings menu open');
  });

  test('every accent colour', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await pedal.enableAudio();
    const gear = page.getByRole('button', { name: 'Display settings' });
    await gear.click();
    const group = page.getByRole('group', { name: 'Accent color' });

    for (const color of ['Green', 'Teal', 'Blue', 'Purple', 'Pink', 'Yellow']) {
      await group.getByRole('radio', { name: color }).check();
      await pedal.expectAccessible(`accent colour ${color}`);
    }
  });

  test('Setup and its help popovers', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await pedal.enableAudio();
    await pedal.openSetup();
    await pedal.expectAccessible('Setup open');

    for (const label of [
      'About the noise gate',
      'About Detect noise',
      'About latency compensation',
      'About Calibrate',
    ]) {
      await pedal.setupDialog.getByRole('button', { name: label }).click();
      await expect(page.getByRole('note', { name: label })).toBeVisible();
      await pedal.expectAccessible(`Setup, "${label}" open`);
      await pedal.setupDialog.getByRole('button', { name: label }).click();
    }
  });

  test('Setup while measuring', async ({ page }) => {
    // A quiet tone keeps noise detection running for its full 2 s.
    const pedal = await Pedal.open(page, { syntheticInputDb: -50 });
    await pedal.enableAudio();
    await pedal.openSetup();
    await pedal.detectNoiseButton.click();
    await expect(pedal.footswitch(1)).toBeDisabled();

    await pedal.expectAccessible('noise detection running');
  });

  test('the microphone permission error', async ({ page }) => {
    const pedal = await Pedal.open(page, { mediaErrorName: 'NotAllowedError' });
    await pedal.enableAudioButton.click();
    await expect(pedal.alert).not.toBeEmpty();

    await pedal.expectAccessible('microphone permission denied');
  });

  test('the suspended alert and the no-input notice', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await pedal.enableAudio();
    await pedal.suspendAudio();
    await expect(pedal.suspendedAlert).toContainText('Audio was paused');
    await pedal.expectAccessible('audio suspended');

    await pedal.suspendedAlert.getByRole('button', { name: 'Resume audio' }).click();
    await pedal.unplugInput();
    await pedal.tap(1);
    await expect(pedal.notice).toContainText('No input is connected');
    await pedal.expectAccessible('input unplugged, with a notice');
  });
});
