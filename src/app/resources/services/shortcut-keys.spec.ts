import { TestBed } from '@angular/core/testing';

import { ShortcutKeys } from './shortcut-keys';

function keydownOn(target: Element, init: KeyboardEventInit = {}): KeyboardEvent {
  let captured: KeyboardEvent | undefined;
  document.addEventListener('keydown', (event) => (captured = event), { once: true });
  target.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, ...init }));
  return captured!;
}

describe('ShortcutKeys', () => {
  let shortcutKeys: ShortcutKeys;

  beforeEach(() => {
    shortcutKeys = TestBed.inject(ShortcutKeys);
  });

  afterEach(() => document.body.replaceChildren());

  it('accepts plain keys on the page and on buttons', () => {
    const button = document.body.appendChild(document.createElement('button'));

    expect(shortcutKeys.isShortcutKeyEvent(keydownOn(document.body))).toBe(true);
    expect(shortcutKeys.isShortcutKeyEvent(keydownOn(button))).toBe(true);
  });

  it('ignores keys typed into form controls', () => {
    for (const tag of ['input', 'select', 'textarea']) {
      const control = document.body.appendChild(document.createElement(tag));
      expect(shortcutKeys.isShortcutKeyEvent(keydownOn(control))).toBe(false);
    }
  });

  it('ignores keys inside an open dialog, but still sees them as plain keys', () => {
    const dialog = document.body.appendChild(document.createElement('dialog'));
    const button = dialog.appendChild(document.createElement('button'));
    dialog.open = true;

    expect(shortcutKeys.isShortcutKeyEvent(keydownOn(button))).toBe(false);
    expect(shortcutKeys.isPlainKeyEvent(keydownOn(button))).toBe(true);
  });

  it('ignores browser and system shortcuts', () => {
    expect(shortcutKeys.isShortcutKeyEvent(keydownOn(document.body, { ctrlKey: true }))).toBe(
      false,
    );
    expect(shortcutKeys.isShortcutKeyEvent(keydownOn(document.body, { metaKey: true }))).toBe(
      false,
    );
    expect(shortcutKeys.isShortcutKeyEvent(keydownOn(document.body, { altKey: true }))).toBe(false);
  });
});
