import { type Page } from '@playwright/test';

import { Pedal } from './support/pedal';
import { expect, test } from './support/test';

test.describe('accent colour setting', () => {
  const getAccentColor = (page: Page) =>
    page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--app-color-accent').trim(),
    );

  test.beforeEach(async ({ page }) => {
    await Pedal.open(page);
  });

  test('changes the accent from the gear, and remembers it', async ({ page }) => {
    const gear = page.getByRole('button', { name: 'Display settings' });
    await gear.click();
    const group = page.getByRole('group', { name: 'Accent color' });
    await expect(group).toBeVisible();
    await expect(group.getByRole('radio', { name: 'Green' })).toBeChecked();

    await group.getByRole('radio', { name: 'Purple' }).check();
    expect(await getAccentColor(page)).toBe('#bf8cff');

    await page.reload();
    expect(await getAccentColor(page)).toBe('#bf8cff');
    await gear.click();
    await expect(page.getByRole('radio', { name: 'Purple' })).toBeChecked();
  });

  test('works from the keyboard and closes with Escape', async ({ page }) => {
    const gear = page.getByRole('button', { name: 'Display settings' });
    await gear.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('radio', { name: 'Green' })).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Teal' })).toBeChecked();
    expect(await getAccentColor(page)).toBe('#40cbe0');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('group', { name: 'Accent color' })).toBeHidden();
    await expect(gear).toBeFocused();
  });
});
