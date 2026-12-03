/**
 * Voice settings for the chant: a register (where the fundamental sits) and a
 * tone (how much air, how much vibrato, how bright).
 *
 * The register also scales the formants, because a shorter vocal tract raises
 * all of them together — that is what makes a voice read as higher or lower,
 * not the pitch alone. The labels stay descriptive: low, mid, high.
 */

export type RegisterId = "low" | "mid" | "high";
export type ToneId = "warm" | "soft" | "airy" | "bright";

export interface Register {
  readonly id: RegisterId;
  readonly label: string;
  /** Default fundamental, Hz. */
  readonly hz: number;
  /** Multiplier for every formant. */
  readonly formantScale: number;
}

export interface Tone {
  readonly id: ToneId;
  readonly label: string;
  /** Output gain for the filtered voice, 0..1. */
  readonly gain: number;
  /** Breath-noise gain, 0..1. */
  readonly breath: number;
  readonly vibratoCents: number;
  readonly vibratoHz: number;
  /** High-shelf gain at 2.8 kHz, dB. Negative is softer. */
  readonly tilt: number;
}

export const REGISTERS: readonly Register[] = [
  { id: "low", label: "Low", hz: 88, formantScale: 0.88 },
  { id: "mid", label: "Mid", hz: 116, formantScale: 1 },
  { id: "high", label: "High", hz: 150, formantScale: 1.12 },
];

export const TONES: readonly Tone[] = [
  { id: "warm", label: "Warm", gain: 0.3, breath: 0.03, vibratoCents: 8, vibratoHz: 4.6, tilt: 0 },
  { id: "soft", label: "Soft", gain: 0.2, breath: 0.065, vibratoCents: 5, vibratoHz: 3.8, tilt: -4 },
  { id: "airy", label: "Airy", gain: 0.16, breath: 0.1, vibratoCents: 3, vibratoHz: 3.4, tilt: 1 },
  { id: "bright", label: "Bright", gain: 0.28, breath: 0.03, vibratoCents: 9, vibratoHz: 5.2, tilt: 4 },
];

export function registerById(id: RegisterId): Register {
  const found = REGISTERS.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`unknown register ${id}`);
  return found;
}

export function toneById(id: ToneId): Tone {
  const found = TONES.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`unknown tone ${id}`);
  return found;
}

export interface Voice {
  readonly hz: number;
  readonly formantScale: number;
  readonly gain: number;
  readonly breath: number;
  readonly vibratoCents: number;
  readonly vibratoHz: number;
  readonly tilt: number;
}

export function voiceFor(register: RegisterId, tone: ToneId): Voice {
  const r = registerById(register);
  const t = toneById(tone);
  return {
    hz: r.hz,
    formantScale: r.formantScale,
    gain: t.gain,
    breath: t.breath,
    vibratoCents: t.vibratoCents,
    vibratoHz: t.vibratoHz,
    tilt: t.tilt,
  };
}
