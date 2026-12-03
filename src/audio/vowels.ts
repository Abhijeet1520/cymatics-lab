/**
 * Chant presets, synthesized rather than recorded.
 *
 * Each chant is a fundamental (the oscillator) driven through three bandpass
 * "formant" filters. A vowel is mostly its first three formants; moving them
 * through the keyframes below is what turns a buzz into an approximate voice.
 *
 * The numbers are from the usual F1/F2/F3 charts for an adult voice, rounded.
 * This is a crude instrument, and the app says so: it is not a recording of a
 * person, and it is not a measurement of a tradition.
 */

export type ChantId = "om" | "ah" | "oh" | "mm";

export interface Keyframe {
  /** Position in the cycle, 0..1. */
  readonly at: number;
  readonly f1: number;
  readonly f2: number;
  readonly f3: number;
  /** Relative loudness of this part of the cycle, 0..1. */
  readonly amp: number;
}

export interface Chant {
  readonly id: ChantId;
  readonly label: string;
  /** Fundamental used when the pitch has not been moved. */
  readonly hz: number;
  /** Cycle length in seconds. */
  readonly cycle: number;
  readonly keyframes: readonly Keyframe[];
}

export const CHANTS: readonly Chant[] = [
  {
    id: "om",
    label: "Om",
    hz: 110,
    // a → o (held) → m, then a breath before the next a. The o is the longest
    // part of the word, so it gets the largest share of the cycle.
    cycle: 5.4,
    keyframes: [
      { at: 0.0, f1: 730, f2: 1090, f3: 2440, amp: 1.0 },
      { at: 0.3, f1: 340, f2: 900, f3: 2260, amp: 0.92 },
      { at: 0.56, f1: 300, f2: 870, f3: 2240, amp: 0.88 },
      { at: 0.74, f1: 250, f2: 950, f3: 2150, amp: 0.55 },
      { at: 0.88, f1: 240, f2: 950, f3: 2150, amp: 0.25 },
    ],
  },
  {
    id: "ah",
    label: "Ah",
    hz: 128,
    cycle: 6,
    keyframes: [{ at: 0, f1: 730, f2: 1090, f3: 2440, amp: 1.0 }],
  },
  {
    id: "oh",
    label: "Oh",
    hz: 120,
    cycle: 6,
    keyframes: [{ at: 0, f1: 570, f2: 840, f3: 2410, amp: 1.0 }],
  },
  {
    id: "mm",
    label: "Mm",
    hz: 98,
    cycle: 5,
    keyframes: [{ at: 0, f1: 250, f2: 1000, f3: 2150, amp: 0.7 }],
  },
];

export function chantById(id: ChantId): Chant {
  const chant = CHANTS.find((entry) => entry.id === id);
  if (chant === undefined) throw new Error(`unknown chant ${id}`);
  return chant;
}

export interface Formants {
  readonly f1: number;
  readonly f2: number;
  readonly f3: number;
  readonly amp: number;
}

/** The formants at a phase of the cycle, 0..1, interpolated with a wrap. */
export function formantsAt(chant: Chant, phase: number): Formants {
  const frames = chant.keyframes;
  if (frames.length === 0) throw new Error(`${chant.id}: no keyframes`);
  const safe = Number.isFinite(phase) ? phase : 0;
  const wrapped = ((safe % 1) + 1) % 1;

  if (frames.length === 1) {
    const only = frames[0] as Keyframe;
    return { f1: only.f1, f2: only.f2, f3: only.f3, amp: only.amp };
  }

  let from = frames[frames.length - 1] as Keyframe;
  let to = frames[0] as Keyframe;
  let span = to.at + 1 - from.at;
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i] as Keyframe;
    const b = frames[i + 1] as Keyframe;
    if (wrapped >= a.at && wrapped < b.at) {
      from = a;
      to = b;
      span = b.at - a.at;
      break;
    }
  }
  // Outside the keyframes: the tail wraps to the first frame.
  if (wrapped >= (frames[frames.length - 1] as Keyframe).at) {
    from = frames[frames.length - 1] as Keyframe;
    to = frames[0] as Keyframe;
    span = to.at + 1 - from.at;
  }

  const t = span === 0 ? 0 : ((wrapped - from.at + 1) % 1) / span;
  // Smoothstep: a mouth does not change shape linearly.
  const eased = Math.max(0, Math.min(1, t));
  const mix = (a: number, b: number): number =>
    a + (b - a) * (eased * eased * (3 - 2 * eased));
  return {
    f1: mix(from.f1, to.f1),
    f2: mix(from.f2, to.f2),
    f3: mix(from.f3, to.f3),
    amp: mix(from.amp, to.amp),
  };
}
