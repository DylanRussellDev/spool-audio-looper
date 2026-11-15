import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ACCENT_COLORS, ACCENT_COLOR_STORAGE_KEY } from '@resources/constants/accent-color';

import { AccentColor } from './accent-color';

describe('AccentColor', () => {
  const root = document.documentElement;

  const createAccentColor = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    return TestBed.inject(AccentColor);
  };

  beforeEach(() => localStorage.clear());

  afterEach(() => {
    root.style.removeProperty('--app-color-accent');
    root.style.removeProperty('--app-color-accent-dim');
  });

  it('starts green and applies it to the page', () => {
    expect(createAccentColor().currentId()).toBe('green');
    expect(root.style.getPropertyValue('--app-color-accent')).toBe(ACCENT_COLORS.green.color);
  });

  it('applies both the bright and dim colour, and remembers the choice', () => {
    createAccentColor().select('purple');

    expect(root.style.getPropertyValue('--app-color-accent')).toBe(ACCENT_COLORS.purple.color);
    expect(root.style.getPropertyValue('--app-color-accent-dim')).toBe(
      ACCENT_COLORS.purple.dimColor,
    );

    root.style.removeProperty('--app-color-accent');
    expect(createAccentColor().currentId()).toBe('purple');
    expect(root.style.getPropertyValue('--app-color-accent')).toBe(ACCENT_COLORS.purple.color);
  });

  it('falls back to green when the saved colour is no longer offered', () => {
    localStorage.setItem(ACCENT_COLOR_STORAGE_KEY, 'red');

    expect(createAccentColor().currentId()).toBe('green');
  });

  it('offers no red or orange, which mean Recording and Overdubbing', () => {
    const ids = Object.keys(ACCENT_COLORS);

    expect(ids).not.toContain('red');
    expect(ids).not.toContain('orange');
  });
});
