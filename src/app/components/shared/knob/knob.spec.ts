import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Knob } from './knob';

@Component({
  imports: [Knob],
  template: `
    <app-knob inputId="test-knob" [max]="max()" [(value)]="value">
      Volume <span>track 2</span>
    </app-knob>
  `,
})
class Host {
  public readonly max = signal(1);
  public readonly value = signal(0.5);
}

describe('Knob', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let slider: HTMLInputElement;

  const drag = (type: string, clientY: number) =>
    slider.dispatchEvent(new PointerEvent(type, { button: 0, pointerId: 1, clientY }));

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    await fixture.whenStable();
    slider = fixture.nativeElement.querySelector('input');
  });

  it('is a slider labelled by its content, showing the value as a percentage', () => {
    const label = fixture.nativeElement.querySelector('label') as HTMLLabelElement;

    expect(label.htmlFor).toBe('test-knob');
    expect(slider.id).toBe('test-knob');
    expect(label.textContent).toContain('track 2');
    expect(label.textContent).toContain('50%');
    expect(slider.getAttribute('aria-valuetext')).toBe('50%');
  });

  it('updates the value as it moves', () => {
    slider.value = '0.8';
    slider.dispatchEvent(new Event('input'));

    expect(host.value()).toBe(0.8);
  });

  it('turns like a knob when dragged up and down', () => {
    const values: number[] = [];

    drag('pointerdown', 100);
    // 150 px is a full turn, so 30 px up is +20%, then 75 px down from the start is -50%.
    drag('pointermove', 70);
    values.push(host.value());
    drag('pointermove', 175);
    values.push(host.value());
    drag('pointerup', 175);
    drag('pointermove', 0);

    expect(values).toEqual([0.7, 0]);
    expect(host.value()).toBe(0);
  });

  it('scales the drag to a larger range, such as 200% gain', async () => {
    host.max.set(2);
    host.value.set(1);
    await fixture.whenStable();

    // A full turn covers 0..2, so 30 px up adds 0.4.
    drag('pointerdown', 100);
    drag('pointermove', 70);
    drag('pointerup', 70);

    expect(host.value()).toBe(1.4);
    expect(slider.max).toBe('2');
  });
});
