# Cymatics Lab

Sound drives a virtual plate; sand settles on the nodal lines. Every pixel is
computed from the mode function — there is no stock footage, no AI image, and no
audio leaves the tab.

**Live:** <https://abhijeet1520.github.io/cymatics-lab/> — the same build, no
backend, no account.

**One sentence to keep:** *the pattern is the medium's response to the drive,
not a portrait of the sound.*

```bash
npm install
npm run dev        # http://localhost:5173
npm run test       # Vitest: the mathematics
npm run test:e2e   # Playwright: the app, exports, microphone fallback
npm run build      # static output in dist/ (no server required)
```

Node 22+, Chromium/Firefox/Safari with WebGL2 and `EXT_color_buffer_float`.

---

## What it does

- Reads a **microphone**, an **audio file**, an **oscillator**, or a **synthesized
  chant** through a single `AnalyserNode` (fftSize 2048, no built-in smoothing —
  the tool smooths its own peaks so the mapping can be inspected).
- Picks spectral peaks above a dB floor, interpolates their frequency, smooths
  them with an exponential moving average, and maps them to a **Chladni mode
  table**.
- Runs 10k–65k particles through a WebGL2 ping-pong simulation that descends the
  blended `|w|` potential, so the sand gathers where `w = 0`.
- Shows the current `(m, n)`, `m² + n²`, the nominal frequency and the detune,
  the full table (61 entries) and the equation. The table is also printed to the
  console on load so the mapping can be audited.
- Exports a PNG of the plate and a 5-second WebM.

### Chant

Four vowels — **Om**, **Ah**, **Oh**, **Mm** — synthesized, not sampled: a
glottal-ish pulse at the chosen pitch (harmonics falling as `1/n^1.35`, phase
alternating) through **five** band-pass formants. The first three move with the
vowel; the fourth and fifth (3300, 3750 Hz) stay put for presence. Each has its
own gain, so F1 and F2 lead and F3 cannot dominate the mapping. A band-limited
breath sits under the voice, a slow vibrato rides `detune`, and the breath
envelope has its own gain stage — no `AudioParam` carries both automation and a
connected signal. *Om* moves a → o → m over 5.4 s, with the **o held for the longest part**
(0.30–0.56 of the cycle, then closing slowly to the nasal); the pitch slider
sets the fundamental.

**Voice.** Two more controls change *who* is singing, not what:

| Register | Pitch | Formants | Reads as |
| --- | --- | --- | --- |
| Low | 88 Hz | ×0.88 | a longer tract |
| Mid | 116 Hz | ×1.00 | neutral |
| High | 150 Hz | ×1.12 | a shorter tract |

| Tone | Gain | Breath | Vibrato | Shelf |
| --- | --- | --- | --- | --- |
| Warm | 0.30 | 0.03 | 8 ¢ @ 4.6 Hz | flat |
| Soft | 0.20 | 0.065 | 5 ¢ @ 3.8 Hz | −4 dB |
| Airy | 0.16 | 0.10 | 3 ¢ @ 3.4 Hz | +1 dB |
| Bright | 0.28 | 0.03 | 9 ¢ @ 5.2 Hz | +4 dB |

The register scales the formants as well as the pitch — that is what makes a
voice read as low or high, not pitch alone. `Soft` and `Airy` are the calm end:
quieter, more breath, slower vibrato. Twelve voices, all computed.

**Human drift.** A voice is never still, so the synth is never quite still
either: each formant wanders by up to 1.8 %, the pitch by up to 0.4 %, the level
breathes by ±5 %, and the vibrato swells and settles instead of holding a
constant depth. The vowel shape itself eases with a smoothstep, because a mouth
does not change shape linearly.

**Silent.** `M` (or the *Silent* checkbox) mutes the output while the analysis
keeps running — the plate goes on moving with the sound switched off. The
analyser sits before the output gain, so nothing about the mapping changes.

A recorded voice — or a TTS call — is deliberately not used: `speechSynthesis`
cannot be routed into an `AnalyserNode`, most voices need a network, and the
output would not be reproducible or offline. A sample would need a licence and
a person. The formant model is the honest version of the same input.

Because a voice is mostly its formants, the strongest spectral peak is a partial
around 600–900 Hz rather than the fundamental. The plate follows that partial,
which is why a chant and a 110 Hz sine do not look alike — the sine has no
formants. Nothing is recorded, and no sample of a person is used; the vowel is an
approximation from the usual F1/F2/F3 charts, and the explain panel says so.

## What it deliberately does not do

- No healing, chakra, "frequency" or Solfeggio framing; no copy calling the
  result the sound's "signature" or "true shape".
- No AI imagery, no stock footage, no bird.
- No accounts, no analytics, no backend, no network requests after load.
- It does not listen to the microphone when the microphone is not selected, and
  it never records or uploads it when it is.

---

## The mathematics

### 1. Square-plate mode

For `x, y ∈ [0, 1]` and integers `m < n`:

```
w(x, y) = cos(nπx)·cos(mπy) − cos(mπx)·cos(nπy)

∂w/∂x = −nπ·sin(nπx)·cos(mπy) + mπ·sin(mπx)·cos(nπy)
∂w/∂y = −mπ·cos(nπx)·sin(mπy) + nπ·cos(mπx)·sin(nπy)
```

Nodal lines are the set `w = 0`. `m = n` makes `w ≡ 0`, so the table only holds
`m < n`; `(n, m)` gives `−w`, the same figure.

`src/math/modes.ts` is the whole of this, with `Vitest` coverage: antisymmetry,
zero along `x = y`, gradient agreement with central differences to 1e-4, table
ordering, the 440 Hz case, and the sweep.

### 2. Sand

Each particle carries a position `p` and is integrated at a fixed step:

```
w, ∇w  = blended field at p
grip   = smoothstep(0, 0.018, |w|)          // the drive loses grip at the node
p     -= sign(w)·∇w · grip · step / (1 + 0.22·|∇w|)
p     += jitter · (1 + 3.5·near) · noise    // random walk, stronger on the line
p     =  clamp(p, 0.002, 0.998)
```

Three choices are display decisions, and they are stated rather than hidden:

- **`grip`** stops the descent a hair before the nodal line. Without it the flow
  compresses every basin into a few bright knots; with it the sand stops and
  only the jitter moves it, which is what draws a *line* instead of a *blob*.
- **Jitter scales with amplitude** (and with onsets, so a beat visibly strikes
  the plate). It is the diffusion that spreads grains along the line. Reduced
  motion sets it to zero.
- **Two simulation steps per frame** so the sand settles in about a second
  instead of two. The step is fixed, never tied to wall-clock time.

The result is a *convergence to* the nodal set, not a physical sand-transport
model: density along a line is not uniform, because basins of different widths
feed different segments. Real plates show the same unevenness, more mildly.

### 3. The mode table

```
f(m, n) ≈ C · (m² + n²),   C = 8.8 Hz
```

`C` is a **calibration constant, not a material property**. The table runs
`m, n ∈ 1..12`, `m < n`, 61 distinct sums, from `(1,2)` at 44.0 Hz to `(11,12)`
at 2332.0 Hz. This is the *simply supported* plate approximation. A free-edge
plate has a different spectrum; the real one is not `m² + n²`. The README could
not fix that, so the app says it in the explain panel instead.

`m² + n²` is not injective: `(1,8)` and `(4,7)` both give 65 and produce
different figures. The table keeps the pair with the smallest `m` and marks the
collision in the console. True superposition of both would be the physical
answer; picking one and saying so is the honest approximation for v1.

`C = 8.8` puts **440 Hz exactly on `(1,7)`** — `440 / 8.8 = 50 = 1² + 7²` — which
makes the acceptance test auditable by hand. Frequencies above 2332 Hz clamp to
the top mode; below 44 Hz they clamp to the first. The oscillator is limited to
60–2000 Hz for that reason.

### 4. Audio → mode

1. `getFloatFrequencyData` (dB) over 1024 bins (fftSize 2048, ~21.5 Hz per bin).
2. The spectrum is smoothed into an envelope (100 Hz window), peaks are found on
   *that*, and each is snapped to the strongest raw bin inside its hump with a
   parabolic fit. Without the envelope, a voice reports three neighbouring
   harmonics of one formant; with it, it reports the formants.
3. The three strongest peaks, each matched to a smoothed peak within 6 % and
   eased with α = 0.6; unmatched peaks decay 0.86 per frame and drop below 2 %.
4. `blendForPeaks`: the strongest peak picks its nearest table entry at weight
   1. Each further peak adds its own entry at `0.35 · amp/amp_max`, skipping
   duplicates. Weights are normalised to a convex combination.
5. The display eases toward that blend (α = 0.4) so two competing modes do not
   flicker. **Lock** freezes the current mode.
6. Onsets come from spectral flux (`Σ max(0, mag − mag_prev)` above 1.8× its
   moving average) and spike the jitter.

`0.35` is the secondary-mode cap. Linear superposition of three driven modes
washes the nodal lines into mush; capping the secondaries keeps the dominant
figure legible. That is a rendering decision, and the explain panel says so.

---

## Rendering

- One `RGBA32F` texture of 256 × 256 = **65,536 particle slots** (position in
  `xy`, seed and energy in `zw`), ping-ponged through two framebuffers.
- The simulation is a full-screen fragment pass; blending is explicitly disabled
  there (accumulating the previous texture drives the state to infinity — this
  was a real bug, found by hashing the texture).
- The particle pass is `gl.POINTS` with `gl_VertexID` addressing, additive
  blending, off-white sand on near-black.
- The analytic nodal lines are a second full-screen pass computing `|w|` and
  drawing `1 − smoothstep(0, 0.009, |w|)`. It is the same function the particles
  descend, so the two views cannot disagree — they are a check on each other.
- Adaptive quality drops the particle count by 25 % after 90 consecutive frames
  slower than 22 ms (minimum 20k).

## Determinism

`mulberry32(seed)` lays out the particles; the simulation step is fixed. With
`?deterministic=1` the jitter is zero and the loop does not auto-step, so
`__lab.step(n)` produces a byte-identical state texture. The Playwright test
loads the page twice, forces `(1,7)`, steps 120 times and compares an FNV-1a
hash of the readback.

## Controls

| Control | Effect |
| --- | --- |
| `space` | play / pause |
| `L` | lock the current mode |
| `E` | export PNG |
| Source | microphone, file, oscillator, or chant |
| Drive | oscillator frequency, 60–2000 Hz |
| Sweep 200 → 1000 | 9-second sweep, for watching the mapping advance |
| Seed / Re-scatter | initial layout |
| Particles | 10k–65,536 |
| Nodal lines | analytic `|w| = 0` underneath the sand |
| `M` | silent — the plate keeps moving |
| Reduced motion | no jitter (also follows `prefers-reduced-motion`) |

URL parameters: `seed`, `particles`, `freq`, `deterministic=1`, `reduced=1`.

A small debug surface lives on `window.__lab` (`state()`, `step(n)`, `hash()`,
`diagnostics()`, `forceMode(m, n)`, `setFrequency(hz)`); the tests use it and it
is the fastest way to audit the mapping by hand.

---

## Acceptance

| Criterion | How it is checked | Result |
| --- | --- | --- |
| 440 Hz → a documented, stable mode, shown in the UI | `smoke.spec.ts`, `modes.test.ts` | `(1,7)`, s = 50, detune 0.0 Hz |
| 200 → 1000 Hz advances monotonically | dense unit sweep (0.25 Hz steps) + 9-point UI sweep | monotone, 61 entries |
| Seed reproduces the same frame | two page loads, 120 steps, hash compare | identical |
| 60 fps at 60k particles | in-app EMA, then 601 frames over 10 s | 60.1 fps, p50 16.7 ms (idle machine; 38–42 fps at load average 29) |
| No dropped frames over 10 s | 10 s rAF sample at 60,176 particles | p95 16.8 ms, worst 18.0 ms, none > 25 ms |
| Works offline after load | request listener for 2 s after load | no external requests |
| PNG and 5 s WebM exports | download events, file sizes | ~200 kB PNG, ~1 MB WebM |
| No health claims in copy | body text scan for forbidden words | clean |
| Mic denied → oscillator, no modal | clicks Mic without permission | falls back silently |
| Drive change reaches the pattern in < 100 ms | 440 → 900 Hz, polled each frame | 72–75 ms (analyser 46 ms window + 2 frames) |
| A live mic stream drives the plate | synthetic 440 Hz `MediaStream` (headless has no device) | `(1,7)` |
| Explain panel states the approximation | unit + copy test | present |

`npm run test` → 39 tests. `npm run test:e2e` → 16 tests, ~45 s.

## Limits, stated plainly

- One plate geometry (square), one spectrum approximation (`m² + n²`).
- No Faraday waves, no circular Bessel modes, no membrane. Phase 2.
- The chant is a formant approximation, not a voice model: three static-Q
  band-passes, no consonant noise, no glottal pulse shaping.
- Peaks above 2.3 kHz clamp to the top mode; the mapping is for fundamentals and
  low partials, not for a full mix.
- The sand model converges to the nodal set; it is not a granular simulation.
- Firefox and Safari are untested on this machine. The float framebuffer check
  fails loudly rather than drawing a wrong pattern.

## Files

```
src/math/modes.ts       the mode function, gradient, table, blending, PRNG
src/math/modes.test.ts  the mathematics, 17 tests
src/audio/engine.ts     analyser, peak picking, smoothing, onsets, mic/file/osc/chant
src/audio/voices.ts     registers and tones: pitch, formant scale, breath, vibrato
src/audio/vowels.ts     chant presets: formant keyframes and interpolation
src/audio/spectrum.ts   envelope peaks: formants, not harmonics
src/render/lab.ts       WebGL2 ping-pong particles + analytic nodal pass
src/ui/blend.ts         eased mode blending and lock
src/main.ts             wiring, readouts, exports, keyboard, debug API
tests/smoke.spec.ts     the app under Playwright
```

## Design

A precision instrument in a dark room: one plate, one measurement accent, no
decoration. Tokens and the full visual system are in [`DESIGN.md`](DESIGN.md);
product truth is in [`PRODUCT.md`](PRODUCT.md).

- `--void` #07080a page, `--panel` #0c0e11 rail, one accent `--steel` #9fb6c2
  for what is live, sand #efe9dc for the plate and the primary action.
- Sans for the interface, mono for every number. Monospace is for measurements,
  not as a costume.
- The plate is the only large bright object; elevation is a border at rest and a
  single directional shadow on the plate.
- One authored motion: the interface rises once on load, and the readout
  cross-fades when the mode changes. Everything else is 120–180 ms ease-out.
  Reduced motion removes all of it.
- Browser surfaces are themed: selection, caret, scrollbars, focus rings and
  tabular numerals.

## Provenance

Built from the brief in a separate archive, after a reel by *@numenare*
(`Deq6_NfNjpW`) inlaid a real cymatic circle beside a mislabelled bird and
claimed the circle was a trace of its voice. The visual idea was good; the
causality was not. This is the honest half: the medium, the drive, and the
mapping — with the bird left out.
