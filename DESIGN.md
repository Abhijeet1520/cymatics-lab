# Design

The world: **a precision instrument in a dark room.** Not a landing page, not a
mystic poster. One plate under one raking light, and the controls of a machine
that measures it.

## Surface

Near-black, matte, no texture. The only light is the plate and one cold
measurement accent. Backgrounds are surfaces; no grid, no stars, no grain.

| Token | Value | Use |
| --- | --- | --- |
| `--void` | `#07080a` | page |
| `--panel` | `#0c0e11` | rail |
| `--raise` | `#12151a` | controls at rest |
| `--line` | `#1c2026` | hairlines, 1px |
| `--ink` | `#e7e3d9` | primary text |
| `--muted` | `#9a9b97` | secondary text (7.4:1) |
| `--faint` | `#6b6d6b` | tertiary, disabled |
| `--sand` | `#efe9dc` | the plate's sand, primary button fill |
| `--steel` | `#9fb6c2` | measurement accent: active state, focus, detune |

One accent only. `--steel` never fills a large surface; it marks what is live.

## Type

- UI: system sans (`ui-sans-serif`), 13–14px, weight 400/500.
- Data: system mono for every number — readouts, table, fps, kbd. Monospace is
  used because these are measurements, not as a costume.
- Display: the mode value, 40px mono, tabular, tracking `-0.02em`. Weight, not
  gradient, carries emphasis.
- Body measure ≤ 70ch in the explain sheet.

## Form

- Rail 360px, sections separated by hairlines, generous space above a heading
  and tight below it.
- Controls: 1px `--line`, radius 10px, `--raise` fill. Chosen state: `--steel`
  hairline and an inset 1px top highlight, never a glow.
- Primary button: `--sand` fill, `--void` text. No shadow.
- The plate: a square, 1px frame, one soft shadow with an offset (not a halo),
  radius 14px, ratio 1:1 always. The plate is the only large bright object.
- Elevation is declared once: border at rest, shadow only on the plate.

## Motion

One authored moment: **the plate lights up.** On first load the canvas fades
from `--void` over 700ms while the sand is already moving, and on every mode
change the readout crossfades over 160ms. Everything else is 120–180ms
ease-out (`cubic-bezier(0.16, 1, 0.3, 1)`), transform and opacity only. The
segmented controls slide their chosen plate. Reduced motion: none of it.

## Light

A raking spotlight follows the pointer over the plate at 5% screen blend — a
light source, not a decoration; disabled on touch and under reduced motion.
It is the only place anything follows the cursor.

## Browser surfaces

`::selection` sand on steel-tinted alpha; `caret-color: --steel`; thin
scrollbars in `--line`/`--muted`; `:focus-visible` a 1px steel ring with 2px
offset; `font-variant-numeric: tabular-nums` on every number; underline offset
3px on links.

## Copy

Plain, specific, unhedged where the physics is exact and explicit where it is
approximate. Controls name their action ("Lock pattern", "Re-scatter"). No
eyebrow labels, no section numbers, no exclamation.

## Refused

Gradient text, glass panels as decoration, neon, halos, dot-grid overlays,
stacked cards, stock imagery, emoji, and every healing or "frequency" frame.
