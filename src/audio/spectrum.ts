/**
 * Turning a spectrum into a few meaningful peaks.
 *
 * A raw spectrum of a voice is a picket fence: harmonics every 100–150 Hz, and
 * the three loudest bins are often three neighbours of the same formant. Taking
 * the loudest bins therefore reports the pitch, not the vowel.
 *
 * So the spectrum is smoothed into an envelope first — wide enough to merge a
 * harmonic series into one hump, narrow enough to keep two formants apart — and
 * the peaks are found on the envelope, then snapped back to the strongest raw
 * bin inside each hump.
 */

export interface BinPeak {
  /** Bin index of the strongest raw bin near the envelope maximum. */
  readonly bin: number;
  readonly hz: number;
  /** Linear amplitude of that bin. */
  readonly amp: number;
  /** dB of that bin, for the readout. */
  readonly db: number;
}

export interface EnvelopeOptions {
  /** Half-width of the smoothing window, in Hz. */
  readonly smoothHz?: number;
  /** Peaks closer than this are treated as one. */
  readonly separateHz?: number;
  /** How many peaks to return. */
  readonly count?: number;
  /** Peaks below (max − this) in dB are ignored. */
  readonly rangeDb?: number;
}

const DEFAULTS = {
  // Wide enough to merge a harmonic series, narrow enough to keep two formants
  // apart: 100 Hz of smoothing, and peaks closer than 150 Hz are one peak.
  smoothHz: 100,
  separateHz: 150,
  count: 3,
  rangeDb: 30,
} as const;

/** Moving average over `radius` bins, computed with a running sum. */
export function smoothBins(values: Float32Array, radius: number): Float32Array {
  const out = new Float32Array(values.length);
  if (values.length === 0) return out;
  const r = Math.max(0, Math.floor(radius));
  let sum = 0;
  let count = 0;
  for (let i = 0; i <= Math.min(r, values.length - 1); i++) {
    sum += values[i] as number;
    count += 1;
  }
  out[0] = count > 0 ? sum / count : 0;
  for (let i = 1; i < values.length; i++) {
    const add = i + r;
    if (add < values.length) {
      sum += values[add] as number;
      count += 1;
    }
    const drop = i - r - 1;
    if (drop >= 0) {
      sum -= values[drop] as number;
      count -= 1;
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

/**
 * Peaks of the spectral envelope, snapped to the strongest raw bin nearby.
 * `magnitudes` are linear amplitudes, bin 0 first.
 */
export function envelopePeaks(
  magnitudes: Float32Array,
  binHz: number,
  options: EnvelopeOptions = {},
): BinPeak[] {
  const { smoothHz, separateHz, count, rangeDb } = { ...DEFAULTS, ...options };
  const radius = Math.max(1, Math.round(smoothHz / binHz));
  const envelope = smoothBins(magnitudes, radius);

  let max = 0;
  for (const value of envelope) if (value > max) max = value;
  if (max <= 0) return [];
  const floor = max * 10 ** (-rangeDb / 20);

  const candidates: Array<{ bin: number; value: number }> = [];
  for (let i = 1; i < envelope.length - 1; i++) {
    const value = envelope[i] as number;
    if (value < floor) continue;
    if (value <= (envelope[i - 1] as number) || value < (envelope[i + 1] as number)) continue;
    candidates.push({ bin: i, value });
  }
  candidates.sort((a, b) => b.value - a.value);

  const chosen: BinPeak[] = [];
  for (const candidate of candidates) {
    if (chosen.length >= count) break;
    const hz = candidate.bin * binHz;
    if (chosen.some((peak) => Math.abs(peak.hz - hz) < separateHz)) continue;

    // Snap to the strongest raw bin inside the hump.
    const from = Math.max(1, candidate.bin - radius);
    const to = Math.min(magnitudes.length - 1, candidate.bin + radius);
    let best = candidate.bin;
    for (let i = from; i <= to; i++) {
      if ((magnitudes[i] as number) > (magnitudes[best] as number)) best = i;
    }
    const amp = magnitudes[best] as number;
    // Parabolic interpolation on the raw bins, so a pure tone reads its own
    // frequency rather than the nearest bin.
    const left = magnitudes[best - 1] ?? 0;
    const right = magnitudes[best + 1] ?? 0;
    const denom = left - 2 * amp + right;
    const offset = denom === 0 ? 0 : (0.5 * (left - right)) / denom;
    const refined = (best + Math.max(-0.5, Math.min(0.5, offset))) * binHz;
    chosen.push({
      bin: best,
      hz: refined,
      amp,
      db: amp > 0 ? 20 * Math.log10(amp) : -Infinity,
    });
  }
  return chosen;
}
