import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AUDIBLE_STATES, TRACK_STATE_LABELS } from '@resources/constants/footswitch';
import { PressSource } from '@resources/models/footswitch';
import { FootswitchAction, TrackState } from '@resources/models/track';
import { ShortcutKeys } from '@resources/services/shortcut-keys';

import { FootswitchGesture } from './footswitch-gesture';

@Component({
  imports: [],
  selector: 'app-footswitch',
  styleUrl: './footswitch.scss',
  templateUrl: './footswitch.html',
  host: {
    '(document:keydown)': 'pressShortcut($event)',
    '(document:keyup)': 'releaseShortcut($event)',
    // Switching windows mid-press would swallow the key-up and leave a hold running.
    '(window:blur)': 'cancel()',
  },
})
export class Footswitch {
  /* --- INJECTIONS --- */

  private readonly _shortcutKeys = inject(ShortcutKeys);

  /* --- INPUTS & MODELS --- */

  /** Beats left before this track's waiting take starts, or null when it isn't counting. */
  public readonly countInBeat = input<number | null>(null);

  /** Id of the text explaining tap, double-tap and hold, shared by all footswitches. */
  public readonly describedBy = input<string>();

  public readonly disabled = input(false);

  /** Mute all is on: the loop keeps running but can't be heard. */
  public readonly isMuted = input(false);

  /** The last-touched track, which Undo and Redo act on. */
  public readonly isSelected = input(false);

  /** Key that works this footswitch from anywhere on the page, e.g. '1'. */
  public readonly shortcutKey = input<string>();

  public readonly state = input.required<TrackState>();
  public readonly trackId = input.required<number>();

  /* --- OUTPUTS (EVENTS) --- */

  public readonly action = output<FootswitchAction>();

  /* --- STATE & COMPUTED VARIABLES --- */

  protected readonly isPressed = signal(false);

  protected readonly isSilenced = computed(
    () => this.isMuted() && AUDIBLE_STATES.has(this.state()),
  );

  protected readonly stateLabel = computed(() => {
    const label = TRACK_STATE_LABELS[this.state()];
    return this.isSilenced() ? `${label} (muted)` : label;
  });

  private readonly _gesture = new FootswitchGesture();
  private _pressSource: PressSource | null = null;

  /* --- CONSTRUCTOR & LIFECYCLE HOOKS --- */

  constructor() {
    this._gesture.actions$
      .pipe(takeUntilDestroyed())
      .subscribe((action) => this.action.emit(action));
    inject(DestroyRef).onDestroy(() => this._gesture.destroy());
  }

  /* --- PROTECTED METHODS --- */

  protected cancel(): void {
    if (!this.isPressed()) {
      return;
    }
    this._pressSource = null;
    this.isPressed.set(false);
    this._gesture.cancel();
  }

  protected pressKey(event: Event): void {
    event.preventDefault();
    // Auto-repeat would re-press while the key is held, breaking hold detection.
    if (event instanceof KeyboardEvent && event.repeat) {
      return;
    }
    this._press('focus-key');
  }

  protected pressPointer(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }
    // Capturing the pointer means the release still reaches this button if the finger or
    // mouse slides off it; otherwise a missed release would turn a tap into a hold.
    if (event.currentTarget instanceof Element) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    this._press('pointer');
  }

  protected pressShortcut(event: KeyboardEvent): void {
    if (
      event.key !== this.shortcutKey() ||
      event.repeat ||
      this.disabled() ||
      !this._shortcutKeys.isShortcutKeyEvent(event)
    ) {
      return;
    }
    event.preventDefault();
    this._press('shortcut');
  }

  protected release(): void {
    if (!this.isPressed()) {
      return;
    }
    this._pressSource = null;
    this.isPressed.set(false);
    this._gesture.release();
  }

  protected releaseShortcut(event: KeyboardEvent): void {
    // No form-control check: a key pressed on the page and released in a field still ends.
    if (event.key === this.shortcutKey() && this._pressSource === 'shortcut') {
      this.release();
    }
  }

  /* --- PRIVATE METHODS --- */

  private _press(source: PressSource): void {
    if (this.isPressed()) {
      return;
    }
    this._pressSource = source;
    this.isPressed.set(true);
    this._gesture.press();
  }
}
