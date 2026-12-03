import { Page } from '@playwright/test';

import { ScheduledStart } from './support/audio-probe';
import { Pedal } from './support/pedal';
import { expect, test } from './support/test';

// 240 BPM in 2/4: a half-second bar. Two bars make a one-second loop.
async function setFastTempo(page: Page): Promise<void> {
  await page.getByRole('switch', { name: 'Tempo' }).check();
  await page.getByLabel('BPM').fill('240');
  await page.getByLabel('BPM').press('Tab');
  await page.getByLabel('Time signature').selectOption('2/4');
  await page.getByLabel('Bars').fill('2');
  await page.getByLabel('Bars').press('Tab');
}

const positiveModulo = (value: number, divisor: number) => ((value % divisor) + divisor) % divisor;

test.describe('tempo mode', () => {
  test('remembers its settings after a reload', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await setFastTempo(page);
    await page.getByRole('switch', { name: 'Click' }).check();

    await page.reload();
    await expect(page.getByRole('switch', { name: 'Tempo' })).toBeChecked();
    await expect(page.getByLabel('BPM')).toHaveValue('240');
    await expect(page.getByLabel('Time signature')).toHaveValue('2/4');
    await expect(page.getByLabel('Bars')).toHaveValue('2');
    await expect(page.getByRole('switch', { name: 'Click' })).toBeChecked();
    await expect(pedal.enableAudioButton).toBeVisible();
  });

  test('counts in a bar, then records exactly the set bars on the beat', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await setFastTempo(page);
    await pedal.enableAudio();

    await pedal.tap(1);
    await expect(pedal.notice).toHaveText('Count-in: track 1 records after one bar.');
    await expect(pedal.footswitch(1).locator('.count-in')).toBeVisible();
    await pedal.expectState(1, 'recording');
    await expect(pedal.notice).toHaveText('Track 1 is recording.');
    // No second tap: it stops by itself after two bars.
    await pedal.expectState(1, 'playing', 3000);
    await expect(pedal.loopPosition).toContainText('2 bars · 1.0 s');
    await expect(pedal.loopPosition).toContainText(/Bar [12] · Beat [12]/);

    // The count-in click is a looping one-bar buffer; the loop is two bars.
    const starts = await pedal.getStarts();
    const click = starts
      .filter((start) => start.isLooping)
      .sort((first, second) => first.bufferFrames - second.bufferFrames)[0]!;
    expect(click.offsetFrames).toBe(0);
    const barFrames = click.bufferFrames;
    const track = starts.find((start: ScheduledStart) => start.bufferFrames === 2 * barFrames)!;
    expect(track).toBeDefined();
    // The loop starts exactly one bar after the first count-in click.
    const loopStart = click.whenFrame + barFrames;
    expect(positiveModulo(track.whenFrame - track.offsetFrames - loopStart, 2 * barFrames)).toBe(0);
  });

  test('cancels the count-in with a double-tap', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await page.getByRole('switch', { name: 'Tempo' }).check();
    await pedal.enableAudio();

    await pedal.tap(1);
    await pedal.expectState(1, 'armed');
    // Past the double-tap window, so the next two clicks are a double-tap of their own.
    await page.waitForTimeout(450);
    await pedal.doubleTap(1);
    await pedal.expectState(1, 'empty');
    await expect(page.getByLabel('BPM')).toBeEnabled();
  });

  test('locks the loop settings until Master Reset, keeping them', async ({ page }) => {
    const pedal = await Pedal.open(page);
    await setFastTempo(page);
    await pedal.enableAudio();

    await pedal.tap(1);
    await pedal.expectState(1, 'playing', 4000);
    for (const label of ['BPM', 'Time signature', 'Bars']) {
      await expect(page.getByLabel(label)).toBeDisabled();
    }
    await expect(page.getByRole('switch', { name: 'Tempo' })).toBeDisabled();
    await expect(page.getByRole('switch', { name: 'Click' })).toBeEnabled();

    await pedal.masterResetButton.click();
    await pedal.masterResetButton.click();
    await pedal.expectState(1, 'empty');
    await expect(page.getByLabel('BPM')).toBeEnabled();
    await expect(page.getByLabel('BPM')).toHaveValue('240');
  });

  test('turns the click on and off with C, and keeps it going through playback', async ({
    page,
  }) => {
    const pedal = await Pedal.open(page);
    await setFastTempo(page);
    await pedal.enableAudio();
    await page.locator('body').click({ position: { x: 5, y: 5 } });

    await page.keyboard.press('c');
    await expect(page.getByRole('switch', { name: 'Click' })).toBeChecked();
    await expect(pedal.notice).toHaveText('Click on.');

    await pedal.tap(1);
    await pedal.expectState(1, 'playing', 4000);
    const clicks = (await pedal.getStarts()).filter(
      (start) => start.isLooping && start.bufferFrames < 30_000,
    );
    // One click runs from the count-in on; it isn't restarted when recording begins.
    expect(clicks).toHaveLength(1);

    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('c');
    await expect(page.getByRole('switch', { name: 'Click' })).not.toBeChecked();
  });
});
