import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ACCENT_COLORS } from '@resources/constants/accent-color';
import { AccentColor } from '@resources/services/accent-color';

import { SettingsMenu } from './settings-menu';

describe('SettingsMenu', () => {
  let fixture: ComponentFixture<SettingsMenu>;
  let element: HTMLElement;

  const getRadio = (label: string) =>
    [...element.querySelectorAll<HTMLLabelElement>('.swatch')]
      .find((swatch) => swatch.textContent?.trim() === label)!
      .querySelector('input')!;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SettingsMenu],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(SettingsMenu);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-color-accent');
    document.documentElement.style.removeProperty('--app-color-accent-dim');
  });

  it('has a named gear button that opens the popover', () => {
    const button = element.querySelector('button')!;
    const menu = element.querySelector<HTMLElement>('[popover]')!;

    expect(button.getAttribute('aria-label')).toBe('Display settings');
    expect(button.getAttribute('popovertarget')).toBe(menu.id);
  });

  it('lists every colour in a labelled group, with the current one checked', () => {
    expect(element.querySelector('legend')?.textContent).toBe('Accent color');
    expect(element.querySelectorAll('input[type="radio"]').length).toBe(
      Object.keys(ACCENT_COLORS).length,
    );
    expect(getRadio('Green').checked).toBe(true);
  });

  it('changes the accent when a colour is picked', async () => {
    getRadio('Teal').click();
    await fixture.whenStable();

    expect(TestBed.inject(AccentColor).currentId()).toBe('teal');
    expect(getRadio('Teal').checked).toBe(true);
    expect(getRadio('Green').checked).toBe(false);
  });
});
