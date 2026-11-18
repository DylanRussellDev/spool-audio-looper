# Spool (spool-audio-looper)

Spool is a browser 4-track guitar loop pedal: Angular 22, Web Audio and an AudioWorklet. Desktop
Chrome and Edge only. Out of scope: effects, BPM, saving or exporting loops, MIDI, mobile.

- Coding standards: `angular-context.md` (imported below; it applies in full).
- Product spec: `looper-context.md`. Read it when working on looper behaviour.

This file is the project's living memory. Read it instead of re-exploring the code, and
**update it after every feature**: architecture, decisions and gotchas that a new session
would otherwise have to rediscover. Don't log feature history here; git has that.

@angular-context.md

## Commands

| Task           | Command                                                                         |
| -------------- | ------------------------------------------------------------------------------- |
| Dev server     | `npm start` (port 4200)                                                         |
| Build          | `ng build`                                                                      |
| Unit tests     | `npm test` (Vitest)                                                             |
| E2E tests      | `npm run e2e` (Playwright, installed Chrome, port 4300, one worker)             |
| Lint           | `npm run lint`                                                                  |
| E2E type check | `npx tsc -p e2e --noEmit`                                                       |
| Formatting     | `npx prettier --check "src/**/*.{ts,html,scss}" "e2e/**/*.ts" "public/**/*.js"` |

All of these must pass with no errors or warnings before work is done. Git: `main` on
GitHub `DylanRussellDev/spool-audio-looper` (MIT).

## Working with the user

- Design new features first through a question-and-answer round, then build.
- Stop after each feature for review. Ask before deviating from the spec.
- Commit only when asked.

## Project rules (on top of angular-context.md, and winning where they differ)

- Use relative imports inside a folder group. Group imports: packages, aliases, relative.
- Code files hold only their class. Constants go in `resources/constants/`, interfaces in
  `resources/interfaces/`, type aliases and error classes in `resources/models/`, one file
  per domain (`track`, `noise-gate`, `accent-color`, …).
- No exported functions anywhere. Shared logic is a stateless `@Service()` that callers
  `inject()`; specs get it with `TestBed.inject` in a `beforeEach`.
- Browser storage goes through `PreferenceStorage` (safe `read`/`write`), and only for small
  preferences.

## Architecture (`src/app/`)

- `resources/services/`
  - `audio-engine.ts`: all Web Audio (context, worklet, routing, devices, playback, takes,
    calibration, noise detection). Driven by the store; knows no looper rules.
    `audio-engine.testing.ts` holds `FakeAudioEngine` (signal-backed, `vi.fn`), with statics
    `createProvider(engine)`, `createFakeAudioBuffer()` and `createControlledTake()`.
  - `looper-store.ts`: track state machine, master loop, layers, undo/redo, notices.
  - `input-panel-layout.ts`: the Input panel's collapse state (saved).
  - `accent-color.ts`: the accent colour (saved); sets `--app-color-accent` and
    `--app-color-accent-dim` on `:root`. Injected by `provideAppInitializer` so it applies
    before the first render.
  - `preference-storage.ts`: localStorage with try/catch.
  - Stateless helpers: `LoopTiming`, `MeterLevel`, `Decibels`, `LatencyCalibration`,
    `AudioErrors`, `ShortcutKeys`.
- `resources/models/recorder-messages.ts`: the typed worklet message protocol.
- `public/worklets/recorder-processor.js`: the AudioWorklet. Meters the input, applies the
  noise gate, keeps a 1 s history ring, and records takes into pooled chunks sent as
  transferables.
- `components/looper/`: `looper-page` (layout, Z/Y/M/I shortcuts, Mute all, suspended
  banner), `input-panel`, `noise-gate`, `footswitch` (+ `footswitch-gesture.ts`, a
  per-instance class), `track-volume` (knob), `loop-position` (ring), `master-reset`,
  `settings-menu` (header gear, native popover, accent colour).
- `components/shared/`: `level-meter`, `toggle-switch`.
- `src/styles/_tokens.scss`: SASS palette mapped to `--app-color-*` properties.
- e2e: `e2e/support/pedal.ts` (page helper) and `e2e/support/audio-probe.ts` (init script:
  records playback starts, simulates unplug and suspend, a `loopbackLatencyMs` cable, and a
  `syntheticInputDb` tone with `setInputLevel` and `getOutputPeak`).

### Signal flow

mic → source → inputGain → recorder worklet (meter → gate → history/takes → output) →
monitorGain → speakers. Loops: buffers → part gain → voice fade → track gain → loopBus →
speakers. Monitoring depends on the worklet, so a worklet crash also cuts monitoring.

## Behaviour decisions

- **Tracks:** the first loop sets the master length; later recordings quantize to loop
  boundaries (Waiting state). The master resets when every track is empty.
- **Footswitch:** tap; double-tap within 350 ms stops; hold for 1 s clears. Keys 1–4 do the
  same. Shortcuts ignore form controls (sliders and knobs too), Ctrl/Alt/Meta and key repeat.
- **Overdub:** recorded in segments per loop cycle, then mixed into one layer. Undo/redo act
  on the last-touched track. Master Reset needs two clicks within 3 s.
- **Calibration:** 6 clicks, median of at least 4 that agree, on the raw clock; loops and
  monitor are muted meanwhile. Needs the output to reach the input (cable or mic).
- **Noise gate:** in the worklet after metering. 1 ms attack, 50 ms hold, 100 ms release,
  3 dB hysteresis. The threshold applies before the input gain (the engine sends
  threshold × gain). Slider: Off, then −80…−20 dB. Detect noise listens 2 s after a 250 ms
  lead-in and sets loudest noise + 6 dB; refuses noise above −20 dB.
- **Measurements:** calibration and detection share `_beginMeasurement`/`_finishMeasurement`;
  `isMeasuring` blocks the footswitches and forces the loop bus to 0, then restores it.
- **Mute all (M):** mutes the loop bus only; loops keep running so unmuting is in time.
  Recording still works while muted. Master Reset or clearing every track unmutes. Not saved.
- **Input panel (I):** Settings collapses device, gain, gate, latency and calibrate (`inert`
  after a 200 ms slide). Meter, Monitor, errors and measurement status stay visible. Saved.
- **Monitor:** off by default for built-in mics (a label heuristic).
- **Accent colour:** green (default), teal, blue, purple, pink, yellow. No red or orange:
  they mean Recording and Overdubbing. Each passes 4.5:1 as text on `#34383d`. Saved.
- **Logo:** the `<h1>` is the reel icon `public/logo/logo-icon.png` (238×235, alt
  "Spool"; the tab title is "Spool" too), cut from a dark JPG by unblending the glow into transparency. The favicon is
  that icon on a transparent square (16/32/48/64 px). The older wordmark PNGs are still in
  `public/logo/` but unused.

## Gotchas

- The gate's hysteresis must stay smaller than detection's 6 dB margin, or noise holds the
  gate open.
- Chrome's fake mic in e2e is a loud beep; use `syntheticInputDb` for anything
  level-sensitive.
- The simulated loopback in e2e can read about 3 ms long (one render quantum); the test
  allows 120–124 ms.
- The built-in preview browser can't grant microphone access, so the user tests real audio.
- No Python or ImageMagick on this machine for images; PowerShell `System.Drawing` works.

## Known limits / open items

- Not done yet from angular-context.md: autoCsp with Trusted Types, AXE checks in e2e.
- Audio settings other than the collapse state and accent colour reset on reload.
- No cap on the first recording's length (about 11 MB per minute).
- The meter floor is −60 dB, so gate markers below that sit at the left edge.
