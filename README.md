<p align="center">
  <img src="src/assets/images/logo-icon.png" alt="" width="96" />
</p>

# Spool

Spool is a 4-track loop pedal for guitar that runs in your browser. Plug your guitar into
an audio interface, record a loop, and layer more parts on top. The tracks stay in time with
each other.

![Spool's interface: the input strip and Setup button in the top bar, the loop controls on the left, and four tracks, each with a volume knob above a large round footswitch.](docs/interface.png)

It's built with Angular 22 and the Web Audio API. Recording runs in an AudioWorklet, so the
loops line up to the sample.

- **Four tracks**, each with its own footswitch, volume knob and status light.
- **Loops stay in sync.** The first loop sets the length, and every other track records
  exactly one loop of that length, starting on the loop boundary.
- **Overdub, undo and redo.** Layer parts onto a track, then take them back one at a time.
- **Optional tempo mode.** Set a BPM, time signature and number of bars, get a count-in and a
  metronome click, and the first loop records exactly that many bars, starting on the beat.
- **Built-in helpers.** A noise gate with automatic noise detection, and latency calibration
  so your overdubs land on the beat.
- **Keyboard control.** Every footswitch has a key, so you can play hands-free with a USB
  foot controller that sends key presses.

Spool targets **desktop Chrome and Edge**. It doesn't do effects, tap tempo or syncing to
other apps, saving or exporting loops, MIDI, or mobile.

## Getting started

You need [Node.js](https://nodejs.org/) (the project is developed on Node 24 with npm 11).

```bash
npm install
npm start
```

Open <http://localhost:4200> in Chrome or Edge.

### What you need to play

- **An audio interface** for your guitar (or any audio input). A laptop's built-in microphone
  works too, but it picks up the speakers.
- **Headphones**, or speakers that the input can't hear. Otherwise you get feedback.

## How to use it

### 1. Turn the audio on

Click **Enable audio**. Your browser asks for permission to use the microphone; allow it.
The top bar then shows your input:

| Control      | What it does                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------- |
| Input device | Chooses which input to record from. Switching it doesn't stop your loops.                       |
| Level meter  | Shows how loud the input is. The **CLIP** light turns red if it's too loud: turn the gain down. |
| Gain         | Input volume, 0–200%. Drag the knob up or down, or use the arrow keys.                          |
| Monitor      | Lets you hear your guitar live. It starts **off** for built-in mics, to stop feedback.          |

If something goes wrong (no input found, permission blocked, interface unplugged, or the
browser paused the audio), a message appears under the top bar with a button to fix it.

### 2. Record a loop

Each track has a big round **footswitch**:

| Action         | On the footswitch              | What happens                                                                   |
| -------------- | ------------------------------ | ------------------------------------------------------------------------------ |
| **Tap**        | Empty track, no loop yet       | Starts recording. Tap again to stop: that sets the loop length.                |
|                | Empty track, a loop is playing | Waits for the start of the next loop, records exactly one loop, then plays it. |
|                | Playing                        | Starts overdubbing: everything you play is added on top, loop after loop.      |
|                | Overdubbing                    | Stops overdubbing and keeps playing.                                           |
|                | Stopped                        | Starts playing again, in time with the other tracks.                           |
| **Double-tap** | Any                            | Stops the track (or cancels a recording that's waiting to start).              |
| **Hold 1 s**   | Any                            | Clears the track. This can't be undone.                                        |

The light around each footswitch shows its state:

| Light         | Meaning                                      |
| ------------- | -------------------------------------------- |
| Off           | Empty                                        |
| Blinking red  | Waiting for the next loop to start recording |
| Red           | Recording                                    |
| Orange        | Overdubbing                                  |
| Accent colour | Playing                                      |
| Dim accent    | Stopped                                      |

The ring beside the controls sweeps round once per loop and shows the loop length. When
every track is empty again, the next recording sets a new loop length.

### 3. Mix and fix

- **Volume:** each track has a knob above its footswitch. Drag it up or down, or click it and
  use the arrow keys.
- **Undo / Redo:** removes or restores the newest layer on the selected track (the last one
  you touched, which is outlined). The first recording on a track is never undone; hold the
  footswitch to clear it instead.
- **Mute all:** silences every loop while they keep running in time, so you can play over
  silence and bring them back on the beat. You can still record while muted.
- **Master Reset:** stops and clears everything, including volumes. Click it twice within
  3 seconds to confirm. Your input settings are kept.

### 4. Tempo mode (optional)

Without tempo mode, you set the loop length by tapping the footswitch twice. Turn on the
**Tempo** switch under Mute all to set it in bars instead:

| Setting        | What it does                                                                              |
| -------------- | ----------------------------------------------------------------------------------------- |
| BPM            | 40–240 beats per minute.                                                                  |
| Time signature | 2/4, 3/4, 4/4, 5/4, 6/8, 7/8 or 12/8. 6/8 and 12/8 count dotted quarters (2 and 4 beats). |
| Bars           | The loop length, 1–32 bars.                                                               |
| Count-in       | One bar of clicks before the first recording starts. On by default.                       |
| Click          | A metronome that plays along with your loops (**C** turns it on or off). Off by default.  |
| Click volume   | The small knob beside Click.                                                              |

- **The first loop:** tap a footswitch. Spool counts in one bar (the count shows large on the
  ring and the footswitch), records exactly the set number of bars starting on beat 1, then
  plays the loop. No second tap is needed. Tap during the recording to go straight into
  overdubbing when the loop closes; double-tap to cancel.
- **Tracks 2–4** still start on the next loop boundary, as usual. The last bar before it is
  counted down, so you know when to start playing.
- **The click** has its own path to your speakers: Mute all doesn't silence it, and it's never
  recorded. A microphone can still pick it up from speakers, so use headphones if you record
  with a mic. With Click off, you only hear it during the count-in.
- **The ring** shows a tick at each bar line, the position ("Bar 3 · Beat 2") and the loop
  length ("4 bars · 8.0 s").
- **Locked settings:** while any track holds audio, BPM, time signature, bars and the Tempo
  switch can't be changed, because they define the loop. Count-in, Click and the click volume
  stay adjustable. Clear every track or use Master Reset to change them; Master Reset keeps
  your tempo settings.

### 5. Setup (optional)

Click **Setup** (or press **I**) for the settings you change less often. Each one has an
**i** button that explains it.

- **Noise gate:** silences the input while it's quieter than the threshold, so hum and hiss
  between notes aren't recorded. Its level shows as a line on the input meter. Click
  **Detect noise** and stay quiet for 2 seconds to set it for you.
- **Latency compensation:** your computer adds a small delay between playing and recording,
  which can make overdubs sound late. Click **Calibrate** to measure it. Calibration plays
  clicks and listens for them, so the output has to reach the input: hold the mic near your
  speakers, or connect your interface's output to its input with a cable. You can also type
  the delay in milliseconds.

Esc cancels a measurement that's running; Esc again closes Setup.

### Keyboard shortcuts

| Key         | Action                                               |
| ----------- | ---------------------------------------------------- |
| **1**–**4** | Footswitches 1–4 (tap, double-tap and hold all work) |
| **Z**       | Undo                                                 |
| **Y**       | Redo                                                 |
| **M**       | Mute or unmute all loops                             |
| **C**       | Turn the metronome click on or off (in tempo mode)   |
| **I**       | Open or close Setup                                  |

Shortcuts don't fire while you're typing in a field or while Setup is open.

### Accent colour

The gear button in the top-right picks the accent colour: green, teal, blue, purple, pink or
yellow. Red and orange aren't offered because they mean Recording and Overdubbing. Spool
remembers your choice.

### Good to know

- Loops live in memory only. Reloading the page clears them, and audio settings return to
  their defaults. Only the accent colour and the tempo mode settings are saved.
- A minute of loop uses about 11 MB of memory, and there is no limit on the first loop's
  length.
- If your computer sleeps or another app takes over the audio, Spool keeps your loops and
  asks you to resume.

## Development

| Task       | Command                                                                         |
| ---------- | ------------------------------------------------------------------------------- |
| Dev server | `npm start` (port 4200)                                                         |
| Build      | `npm run build` (output in `dist/`)                                             |
| Unit tests | `npm test` (Vitest)                                                             |
| E2E tests  | `npm run e2e` (Playwright with your installed Chrome)                           |
| Lint       | `npm run lint`                                                                  |
| Formatting | `npx prettier --check "src/**/*.{ts,html,scss}" "e2e/**/*.ts" "public/**/*.js"` |

The e2e tests use Chrome's fake microphone plus a probe script that simulates unplugging the
input, a loopback cable for calibration, and quiet or loud input signals.

### How it's put together

```
src/app/
├── components/
│   ├── looper/      # the pedal page and its parts: footswitch, input strip, Setup, alerts…
│   └── shared/      # knob, level meter, toggle switch, info tip
└── resources/
    ├── services/    # AudioEngine (Web Audio), LooperStore (track state), Playhead, helpers
    ├── constants/   # one file per domain
    ├── interfaces/
    └── models/      # unions, error classes, the worklet message protocol
public/worklets/recorder-processor.js   # the AudioWorklet: metering, noise gate, recording
```

- **`AudioEngine`** owns everything Web Audio: the audio context, input devices, routing,
  playback, recording, calibration and noise detection.
- **`LooperStore`** holds the looper rules: the track state machine, the master loop, layers,
  and undo/redo, plus tempo mode's count-in and fixed-length first take. It drives the engine
  and knows nothing about audio nodes, so it's easy to test.
- **`Playhead`** reads the loop position from the audio clock once per animation frame, for the
  ring, the bar and beat display, and the count-in.
- The **AudioWorklet** meters the input, applies the noise gate, and records into reusable
  chunks that it passes to the main thread without copying.

Signal flow: input → gain → worklet (meter → gate → record) → monitor → speakers. Loops play
as looping buffers through each track's volume into a shared loop bus, all scheduled on the
same audio clock. The metronome is a looping one-bar buffer on its own click bus straight to
the speakers, so Mute all and the recorder never touch it.

`looper-context.md` is the product spec, `angular-context.md` the coding standards, and
`CLAUDE.md` the running notes on design decisions.

## License

[MIT](LICENSE)
