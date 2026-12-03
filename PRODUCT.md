# Product

**Cymatics Lab** is a browser instrument: a tone, a file, a microphone or a
synthesized voice drives a virtual square plate, and sand settles on the nodal
lines. Everything on screen is computed; nothing is sampled, uploaded or
recorded.

## Who it is for

Someone who saw a beautiful cymatics reel and wanted the real thing — and who
will be suspicious of it, because the genre is full of healing claims. The tool
has to earn trust in the first ten seconds: show the mode, show the equation,
show the mapping, and say plainly what is an approximation.

## What is true

- The plate is a square-plate Chladni model, `w = cos(nπx)cos(mπy) −
  cos(mπx)cos(nπy)`, and the sand really descends `|w|`.
- The frequency table is an approximation (`f ∝ m² + n²`, simply supported
  plate), not the free-edge spectrum. It is printed and shown.
- A voice is mostly its formants, so the mapping reads the spectral envelope,
  not the loudest bin.
- Nothing is recorded, uploaded or sent. The microphone is analysed in the tab.

## What is not true, and must never appear

- No healing, chakra, "frequency", Solfeggio or "true shape of sound" claims.
- No "signature", no "portrait of the voice", no lead magnet, no count.
- No stock or AI imagery. Every pixel comes from the mode function.
- No claim that a chant is a recording of a person; the voice is synthesized.

## Modes of use

- **Operate.** Someone sits with it, changes the drive, watches the sand move.
  The interface is a measurement surface: scanability, real numbers, no
  theatre. Design lives in precision — the numerals, the plate's light, the
  weight of a control when it is chosen.

## Non-negotiable behaviours

- Works offline after load; static; no backend; no analytics.
- 60 fps at 60k particles; mic denied falls back silently; reduced motion
  removes the jitter.
- The mode table is inspectable at all times.
