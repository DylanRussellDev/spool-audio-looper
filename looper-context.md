# Project Context: Angular Guitar Loop Pedal (Looper X-style)

## 1. What we are building
A browser-based, 4-track guitar loop pedal built in Angular. It should behave like a hardware loop station (in the style of Ed Sheeran's Looper X setup) and look like a hardware pedal. Audio comes from a live input (guitar via audio interface, or a microphone), is recorded into loops, and is played back in tight sync.

Follow my separate Angular context file for all Angular conventions (component style, state management, file structure, naming, formatting). Do not invent your own conventions where that file covers them. Use TypeScript in strict mode.

## 2. Target platform
- Desktop Chrome and Edge only. No Firefox, Safari or mobile support in v1.
- Use the Web Audio API with an AudioWorklet. Do not use ScriptProcessorNode or MediaRecorder for the core loop engine.

## 3. Audio input and monitoring
- The user selects the input device from a dropdown (enumerate with `navigator.mediaDevices.enumerateDevices()`). Both audio interfaces and built-in/headset mics must work.
- Request the stream with echo cancellation, noise suppression and auto gain control all turned OFF (these ruin guitar audio).
- Provide an input gain control and a live input level meter.
- Provide a Monitor on/off toggle that routes live input to the output. Default on for interfaces; warn about feedback when a built-in mic is selected.
- Latency compensation: a manual offset setting in milliseconds, applied so newly recorded audio lines up with the loop. A simple calibration helper is a nice-to-have, not required.
- Handle permission denied, no input device found, and device unplugged with clear on-screen messages.

## 4. Core looper behavior

### Tracks and timing
- 4 tracks.
- The first loop recorded (on whichever track) sets the master loop length. All other tracks lock to that length.
- Master length stays fixed until all tracks are empty; then the next recording sets a new master length. (Assumption: confirm in review.)

### Footswitch state machine (one footswitch per track)
States: Empty, Recording, Playing, Overdubbing, Stopped.

- Tap on Empty:
  - If no master loop exists: start recording immediately; the next tap on that footswitch ends recording and sets master length, then goes to Playing.
  - If a master loop is playing: wait for the next loop boundary, record exactly one master-length cycle, then auto-switch to Playing.
- Tap on Playing: go to Overdubbing immediately (continuous). Layers keep stacking across loop wraps until the next tap, which returns to Playing.
- Tap on Overdubbing: return to Playing.
- Double-tap: stop the track (Stopped). A tap on a Stopped track restarts it from the loop start, aligned to the master loop position. (Assumption: confirm in review.)
- Hold (about 1 second): clear the track back to Empty.
- Starting playback of any track must be sample-aligned to the master loop position.

### Overdub, undo and redo
- Each track keeps its own stack of layers; every record or overdub pass creates a new layer stored as its own buffer. Playback sums the layers.
- Global Undo and Redo buttons act on the selected or last-touched track: Undo removes that track's most recent layer, Redo restores it. Keep a redo stack per track and clear it when a new layer is recorded.
- Keep the last-touched track visually indicated.

### Clearing and resetting state
- Clearing a track (hold) is permanent and not undoable. It must: stop and disconnect that track's playback nodes, drop every layer buffer and the redo stack so the memory can be garbage collected, set the track to Empty, and turn its LED off. Per-track volume settings are kept.
- If the cleared track was the last-touched track, disable Undo/Redo until another track is touched.
- If the cleared track was the one that originally set the master length but other tracks still have audio, the others keep playing and the master length is unchanged.
- If clearing leaves all 4 tracks empty, reset the master loop length and the loop position indicator so the next recording sets a new master length.
- Provide a clearly labeled "Master Reset" button that stops everything and clears everything in one action. It must:
  - Immediately stop recording, overdubbing and playback on all 4 tracks, and cancel any pending boundary-quantized recording.
  - Clear every track exactly as described for a single clear (stop and disconnect nodes, drop all layer buffers and redo stacks, LEDs off, tracks Empty).
  - Reset the master loop length, the loop position indicator, the last-touched track, and the Undo/Redo state (both disabled afterwards).
  - Reset the per-track volume knobs to their default.
  - Leave input settings alone (selected input device, input gain, Monitor toggle, latency offset) so the user does not have to set them up again. The audio context and microphone stream stay open and ready.
  - Require a confirmation because it is permanent: first click arms it (button flashes/changes label to "Confirm reset"), a second click within about 3 seconds performs it, otherwise it disarms.
  - Leave the app in the same state as a fresh launch after the first user gesture, so a new loop can be recorded straight away.
- If the input device is changed or unplugged while a track is Recording or Overdubbing, discard the in-progress layer, return that track to its previous state (Playing if it had audio, otherwise Empty), keep all other loops playing, and show a clear message. Switching devices while idle must not affect existing loops.
- On component/service destroy (`ngOnDestroy`): stop all playback, disconnect all nodes, close the worklet message port, stop every `MediaStream` track, and close the `AudioContext` so nothing keeps running or holding the microphone.
- Starting a new recording on a cleared track must begin from a fresh state with no leftover layers, redo history or timing from the previous take.

### Mix controls
- Per-track volume only (a knob or slider per track). No effects, reverse or half-speed in v1.
- Optional master output volume is not required in v1.

### Tempo mode (optional)
An optional mode where the user sets a tempo, time signature and loop length in bars, with a count-in and a metronome click. With tempo mode off, everything above works exactly as before.

**Settings**
- A compact row in the controls panel next to the loop position ring, with a **Tempo** on/off toggle. Turning it on reveals the other settings.
- **BPM:** whole numbers from 40 to 240 (number field; arrow keys step it).
- **Time signature:** a dropdown of 2/4, 3/4, 4/4, 5/4, 6/8, 7/8 and 12/8.
- **Beat unit:** BPM and clicks count quarter notes in /4 signatures. In 6/8 and 12/8 they count dotted quarters (2 and 4 beats per bar). 7/8 counts eighth notes (7 beats per bar).
- **Bars:** the loop length in bars, from 1 to 32. Loop length in seconds = bars × beats per bar × 60 / BPM (with the beat unit above).
- **Count-in:** an on/off toggle for a one-bar count-in.
- **Click:** an on/off metronome toggle (off by default) with a small click volume knob beside it.
- Defaults: tempo mode off, 120 BPM, 4/4, 4 bars, count-in on, click off.
- All tempo settings (on/off, BPM, signature, bars, count-in, click, click volume) are saved in browser storage and restored on the next visit.

**First recording (no loop exists yet)**
- One tap on an empty footswitch starts the count-in if it is on; otherwise recording starts immediately (in practice about 20 ms later, so the first click on beat 1 is never late).
- If loops exist but every track is stopped, a new recording counts in again and the loop restarts from beat 1 after it.
- Recording runs for exactly the set number of bars, then stops automatically and the track goes to Playing. No second tap is needed. This recording sets the master loop length.
- Recording starts exactly on beat 1 after the count-in, scheduled on the audio clock (`AudioContext.currentTime`). Latency compensation still applies.
- During the count-in, a double-tap cancels it and the track returns to Empty.
- During the fixed-length recording:
  - A tap queues an overdub that starts the moment the loop closes, so the track goes straight from Recording to Overdubbing.
  - A double-tap cancels the take and the track returns to Empty.
  - A hold clears the track as usual.

**Tracks 2 to 4 (a loop already exists)**
- Recording timing is unchanged: the track waits for the next loop boundary and records exactly one master-length cycle.
- While the first loop is counting in or recording, taps on other tracks are ignored.
- While the track waits, the last bar before the boundary is counted down on screen, with clicks if Click is on, so the player knows exactly when to start.

**Count-in and click**
- The count-in is both audible and visual: a click accented on beat 1, and a large beat countdown on the loop position ring and the waiting footswitch.
- With Click on, the metronome keeps playing in time with the master loop through recording and playback. It starts at the count-in. With no loop yet, it stays silent until a footswitch is tapped.
- The click is never recorded. Warn in the Click setting's help text that a microphone can pick it up from speakers.
- The click has its own route to the output that bypasses the loop bus: Mute all silences the loops but not the click.
- Screen readers: announce when the count-in starts and when recording starts, not every beat.

**Locking and reset**
- While any track holds audio (or is counting in), BPM, time signature, bars and the Tempo toggle itself are locked (disabled), because they define the master loop. Count-in, Click and click volume stay adjustable.
- Clearing every track or Master Reset unlocks them.
- Master Reset keeps all tempo settings and stops the click until the next count-in.

**Loop position ring**
- With tempo mode on, the ring shows a tick at each bar line and the current position as text, e.g. "Bar 3 · Beat 2".

## 5. Pedal UI (hardware look)
- Dark metal pedal enclosure look, with 4 large round footswitches in a row.
- Each footswitch has a colored LED ring showing state: red = Recording, green = Playing, orange = Overdubbing, off or dim = Empty/Stopped.
- A volume knob above each footswitch.
- Global Undo and Redo buttons, a Master Reset button (visually distinct, e.g. a recessed or red-accented button so it is not pressed by accident), plus a Monitor toggle, an input device selector, input gain control and meter.
- A loop position indicator (progress ring or bar) shared by all tracks, showing the current position within the master loop.
- Footswitches must have clear pressed/active visual feedback.

## 6. Keyboard controls
- Keys 1, 2, 3, 4: the four footswitches (tap, double-tap and hold must work with the keyboard too; key-down/key-up timing for hold).
- Z: Undo. Y: Redo.
- C: turn the tempo mode metronome click on or off. It works only while tempo mode is on, even before audio is enabled.
- Ignore key repeat events so holding a key counts as a hold, not repeated taps.
- Prevent shortcuts from firing when focus is in a form control such as the device dropdown.

## 7. Persistence and export
- None in v1. Loops live in memory and are lost on refresh. Do not add save, load or WAV export.
- Small preferences may be saved in browser storage: the accent colour and the tempo mode settings.

## 8. Architecture guidance
- Put audio logic in injectable Angular services, separate from UI components. Suggested split: an audio engine service (AudioContext, worklet, routing), a looper/track service (state machine, layers, undo/redo), and UI components for the pedal, footswitch, knob and meters.
- Keep the UI thin: components call service methods and render service state. No audio logic inside components.
- Load the AudioWorklet processor from a separate file served as a static asset, with the processor written so it can record raw PCM and report back to the main thread.
- Pre-allocate and reuse buffers where practical to avoid glitches. Avoid garbage-heavy work in the audio thread.
- Use looping `AudioBufferSourceNode`s or an equivalent sample-accurate approach so loop points have no gaps or clicks. Schedule starts with `AudioContext.currentTime` for tight sync.
- Resume the AudioContext on a user gesture (browser autoplay rules).
- Comment tricky audio code so I can learn from it.

## 9. How to deliver (important)
Work in stages. Stop after each milestone and wait for my review before continuing.

1. Milestone 1: Project setup, input device selection, monitoring, input meter, and a single track that can record, play and clear, with the AudioWorklet in place.
2. Milestone 2: All 4 tracks, master loop length, boundary-quantized recording on tracks 2 to 4, double-tap stop and hold clear, Master Reset, sample-accurate sync.
3. Milestone 3: Continuous overdub with per-track layer stacks, global undo/redo, per-track volume, latency compensation setting.
4. Milestone 4: Pedal UI polish (LED rings, knobs, enclosure styling, loop position indicator), keyboard shortcuts, error handling.
5. Tempo mode: the settings row, the fixed-length first recording with count-in, the metronome click, the count for waiting tracks, settings locking and saving, and the bar grid on the loop ring.

At the end of each milestone, tell me: what was built, how to run and test it, and anything you were unsure about. Ask before deviating from anything in this document.

## 10. Out of scope for v1
Effects, reverse or half-speed, tempo/BPM sync beyond the optional tempo mode in section 4 (no tap tempo, tempo changes within a loop, or syncing to other apps), saving, loading or exporting loops, MIDI footswitch support, mobile or non-Chromium browsers, backing-track file import.

## 11. Assumptions to confirm
- Master length resets only when all tracks are empty.
- A tap on a Stopped track restarts it aligned to the master loop position.
- Undo/Redo apply to the last-touched track.
- Clearing a track is permanent (not undoable).
- Master Reset stops and clears everything, resets volumes, keeps input settings, and needs a two-click confirmation.
- A device change or unplug mid-recording discards the in-progress layer.
