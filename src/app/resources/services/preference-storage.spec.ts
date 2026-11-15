import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { PreferenceStorage } from './preference-storage';

describe('PreferenceStorage', () => {
  let storage: PreferenceStorage;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    storage = TestBed.inject(PreferenceStorage);
  });

  afterEach(() => vi.restoreAllMocks());

  it('reads back what it wrote, and null for anything unsaved', () => {
    storage.write('looper.test', 'yes');

    expect(storage.read('looper.test')).toBe('yes');
    expect(storage.read('looper.other')).toBeNull();
  });

  it('gives null and ignores writes when the browser blocks storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    expect(() => storage.write('looper.test', 'yes')).not.toThrow();
    expect(storage.read('looper.test')).toBeNull();
  });
});
