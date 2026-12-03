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

CI: `.github/workflows/unit-tests.yml` runs `npm ci` and the unit tests on PRs to `main`
(Node 22). A ruleset on `main` requires a PR and the passing `Unit tests` check (branch up to
date); repo admins can bypass. Renaming that job breaks the ruleset, so update both together.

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
- `components/looper/`: `looper-page` (one-screen layout: header bar, stage, help line;
  Z/Y/M/I shortcuts, Mute all), `input-panel` (the header strip: Enable audio, or device,
  meter, gain knob, Monitor), `alerts` (message line under the header: suspended, audio
  error, built-in mic warning), `setup-dialog` (modal `<dialog>`: noise gate and latency
  calibration), `noise-gate` (inside Setup), `footswitch` (+ `footswitch-gesture.ts`, a
  per-instance class), `loop-position` (ring), `master-reset`, `settings-menu` (header gear,
  native popover, accent colour).
- `components/shared/`: `level-meter`, `toggle-switch`, `knob` (track volume and input gain;
  label projected, `max` input, `size` regular/small), `info-tip` ("i" button opening a
  native popover with help text).
- `src/test-setup.ts`: Vitest setup file; polyfills `<dialog>` methods, which jsdom lacks.
- `src/styles/_tokens.scss`: SASS palette mapped to `--app-color-*` properties.
- e2e: `e2e/support/pedal.ts` (page helper; `expectAccessible(state)` runs AXE with the
  WCAG 2.2 A/AA tags via `@axe-core/playwright`), `e2e/accessibility.spec.ts` (scans every
  screen state: before audio, track states, Mute/Master Reset armed, Setup and each info-tip,
  measuring, settings menu, every accent colour, error/suspended/notice messages) and `e2e/support/audio-probe.ts` (init script:
  records playback starts, simulates unplug and suspend, a `loopbackLatencyMs` cable, and a
  `syntheticInputDb` tone with `setInputLevel` and `getOutputPeak`). Specs import `test` and
  `expect` from `e2e/support/test.ts`, whose auto fixture fails any test during which the page
  reports a CSP or Trusted Types violation.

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
- **Layout:** the whole pedal fits one desktop screen. Everyday controls (device, meter, gain,
  Monitor) live in the header; rarely changed ones (gate, latency, calibrate) in Setup. Long
  explanations sit behind info-tip popovers, not inline text. The running input strip is one
  row (about 52 px): the meter's "Input level" label is visually hidden (`isLabelVisible`),
  and the small knob puts its label beside it.
- **Setup (I):** a modal `<dialog>`; the I key or the header button opens and closes it,
  even before audio starts. `toggle()` reads the native `open` state because the `close`
  event fires a moment after Esc. Esc during a measurement cancels it and keeps Setup open;
  closing Setup cancels any measurement. Track keys (Z/Y/M/1–4) are ignored while it's open
  (`ShortcutKeys.isShortcutKeyEvent` excludes `dialog[open]`; `isPlainKeyEvent` doesn't).
- **Monitor:** off by default for built-in mics (a label heuristic).
- **Accent colour:** green (default), teal, blue, purple, pink, yellow. No red or orange:
  they mean Recording and Overdubbing. Each passes 4.5:1 as text on `#34383d`. Saved.
- **Security policy:** a hand-written CSP `<meta>` in `src/index.html` (not `autoCsp`, whose
  loader Trusted Types blocks): scripts from `'self'` only, Trusted Types limited to Angular's
  `angular` and `angular#bundler` policies, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'none'`. Styles allow `'unsafe-inline'` for Angular's component `<style>`
  tags. Production turns off critical-CSS inlining, whose inline script the policy blocks.
- **Logo:** the `<h1>` is the reel icon `public/logo/logo-icon.png` (238×235, alt
  "Spool"; the tab title is "Spool" too), cut from a dark JPG by unblending the glow into transparency. The favicon is
  that icon on a transparent square (16/32/48/64 px). The older wordmark PNGs are still in
  `public/logo/` but unused.

## Gotchas

- A new screen state (popover, dialog, message, track state) needs a scan in
  `accessibility.spec.ts`. Tap the same track again only after the 350 ms double-tap window.
- The CSP blocks inline scripts, `eval`, other origins (scripts, images, `fetch`) and string
  assignments to `innerHTML` or script URLs. A new external host, CDN or worker needs a
  matching policy change in `src/index.html`; the e2e guard reports what was blocked. New
  specs must import `test` from `./support/test`, not `@playwright/test`, or they skip it.
- The lockfile is npm 11 (`packageManager`); npm 10 drops its `libc` fields. Use
  `npx npm@11.16.0 install` if the local npm is older.

- The gate's hysteresis must stay smaller than detection's 6 dB margin, or noise holds the
  gate open.
- Chrome's fake mic in e2e is a loud beep; use `syntheticInputDb` for anything
  level-sensitive.
- The simulated loopback in e2e can read about 3 ms long (one render quantum); the test
  allows 120–124 ms.
- The built-in preview browser can't grant microphone access, so the user tests real audio.
- In e2e, open Setup (`pedal.openSetup()`) before using the gate or latency controls, and
  close it before touching the pedal: the modal makes everything behind it inert.
- No Python or ImageMagick on this machine for images; PowerShell `System.Drawing` works.

## Known limits / open items

- Spool isn't hosted yet. Some protections only work as HTTP headers, not in the `<meta>` CSP,
  so whoever sets up hosting must add: `Content-Security-Policy: frame-ancestors 'none'`
  (or `X-Frame-Options: DENY`), `Strict-Transport-Security: max-age=31536000`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and
  `Permissions-Policy: microphone=(self), camera=(), geolocation=()`.
- AXE can't measure colour contrast for most pedal text (gradients, pseudo-elements, the
  footswitch overlay); it reports those as "incomplete", not as passes. Check contrast by
  hand when changing colours or backgrounds.
- Audio settings reset on reload; only the accent colour is saved. (The old
  `looper.inputPanelCollapsed` storage key is no longer read.)
- No cap on the first recording's length (about 11 MB per minute).
- The meter floor is −60 dB, so gate markers below that sit at the left edge.
