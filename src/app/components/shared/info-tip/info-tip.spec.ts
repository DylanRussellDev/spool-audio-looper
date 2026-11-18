import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { InfoTip } from './info-tip';

@Component({
  imports: [InfoTip],
  template: `
    <app-info-tip tipId="gate-help" label="About the noise gate">Silences hum.</app-info-tip>
    <app-info-tip tipId="keys" label="Shortcuts" [isLabelVisible]="true">Z undoes.</app-info-tip>
  `,
})
class Host {}

describe('InfoTip', () => {
  let element: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    element = fixture.nativeElement;
  });

  it('names an icon button and points it at the popover holding the help', () => {
    const button = element.querySelector<HTMLButtonElement>('button')!;
    const tip = element.querySelector<HTMLElement>('#gate-help-popover')!;

    expect(button.getAttribute('aria-label')).toBe('About the noise gate');
    expect(button.getAttribute('popovertarget')).toBe('gate-help-popover');
    expect(tip.hasAttribute('popover')).toBe(true);
    expect(tip.textContent).toContain('Silences hum.');
  });

  it('can show its label as the button text instead', () => {
    const button = element.querySelectorAll<HTMLButtonElement>('button')[1]!;

    expect(button.textContent?.trim()).toBe('Shortcuts');
    expect(button.hasAttribute('aria-label')).toBe(false);
  });
});
