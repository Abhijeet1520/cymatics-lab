# What you are looking at

A square metal plate, driven by a tone. Where the plate does not move, sand
collects. Those still places are called **nodal lines**, and their shape is
called a **Chladni figure**, after Ernst Chladni, who drew them with a violin bow
and a plate of sand in 1787.

Drive the plate at a different frequency and a different figure appears. That is
the whole idea.

## What the lab adds

A tone from an oscillator, a file, or a microphone is split into its strongest
frequencies. Each one is matched to the nearest figure in a table of 61 figures.
The plate is then drawn from the actual formula for that figure — not from a
texture, not from a video, not from a picture of a bird — and 60,000 grains of
simulated sand slide downhill on that surface until they rest on the lines.

You can watch the match happen. The panel says which figure is showing, what its
number is, how far the tone is from the figure's nominal frequency, and the whole
table is printed in the browser console when the page loads. If the mapping is
wrong, you can see it is wrong.

## The chant

*Om* takes five and a half seconds, and the **o** is the longest part of it: the
mouth opens on the a, settles into the o and holds there before closing to the
m. A voice also never sits perfectly still — the resonances drift by a fraction,
the pitch wavers by a few cents, the loudness breathes — so the synth drifts
too, a little, on purpose.

You can switch the sound off with **Silent** (or `M`) and watch the plate keep
moving: the analysis happens before the mute, so only the speakers notice.

A recorded voice would need a file, a licence, and a person. This uses none of
those. Pick *Om* and the tool builds a buzz at 110 Hz and runs it through three
filters placed where a human mouth puts the first three resonances of a vowel:
roughly 730, 1090 and 2440 Hz for the open *a*. Over four and a half seconds the
filters slide to the positions for *u*, then close toward *m*, then start again.

Two more controls change who is singing. **Register** sets the pitch and scales
the formants together — a shorter vocal tract raises all of them, which is why a
higher voice does not simply sound like the same voice sped up. **Tone** changes
how much air sits under the note, how fast it wavers, and how bright it is:
*Warm* and *Bright* are forward, *Soft* and *Airy* are the calm end — quieter,
breathier, slower.

That is why *Om* and a 110 Hz sine look different on the plate. The sine has one
frequency; the vowel has a shape. The plate answers the strongest *formant* —
the hump the harmonics sit under — rather than the note you think you are
singing. The tool finds that hump by smoothing the spectrum before it looks for
peaks, so three neighbouring harmonics of one formant do not become three
different notes.

## Three things it is not

**It is not a picture of the sound.** A plate responds to being driven; the
figure is the plate's answer, not the sound's face. Change the plate and the
figure changes while the sound does not. The lab says this in the panel, in the
README, and in the code comment above the shader.

**It is not exact physics.** The frequencies in the table follow
`f ∝ m² + n²`, which is the textbook approximation for a plate supported at its
edges. A real plate, held freely, has a different and messier spectrum. The lab
calls this an approximation everywhere it could be mistaken for a measurement.

**It is not a health tool.** Nothing here has been shown to heal anything. The
app makes no claims about the body, and it does not record or upload your
microphone; the audio is read, turned into numbers, and dropped.

## What to try

1. Press *Sweep 200 → 1000*. The figure climbs the table, one entry at a time,
   and the readout keeps pace.
2. Set 440 Hz. The figure is `(1, 7)` — the 13th entry, `1² + 7² = 50`,
   `50 × 8.8 = 440`. You can check that with a calculator.
3. Press *L* to lock the figure, then speak into the microphone. The sand stays
   still because you asked it to. Press *L* again and it follows your voice.
4. Press *E* to keep the picture. Press *5 s WebM* to keep five seconds of the
   sand moving.

The interesting moment is not the pretty one. It is the moment the readout says
`(1, 7)` and you can point at the formula that produced it.
