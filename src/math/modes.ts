/**
 * Square-plate Chladni modes.
 *
 * For a plate spanning x, y in [0, 1] and integers m, n >= 1:
 *
 *   w(x, y) = cos(n π x) cos(m π y) − cos(m π x) cos(n π y)
 *
 * The nodal lines are the set where w = 0. m = n is degenerate (w ≡ 0), so
 * every pair here has m < n; (n, m) gives −w, the same figure.
 *
 * The frequencies in the table are an approximation, not a solution of the
 * free-edge plate. See README.md § "The mode table".
 */

/** Hz per unit of (m² + n²). Calibration constant, not a material property. */
export const PLATE_HZ = 8.8;

/** Highest plate index in the table. */
export const MAX_INDEX = 12;

export interface Mode {
  /** Smaller index, 1..MAX_INDEX. */
  readonly m: number;
  /** Larger index, 1..MAX_INDEX. */
  readonly n: number;
  /** m² + n², the integer the table is sorted by. */
  readonly s: number;
  /** s · PLATE_HZ. Nominal drive frequency of this mode. */
  readonly hz: number;
}

export interface Peak {
  readonly hz: number;
  /** Linear amplitude, 0..1. */
  readonly amp: number;
}

/** The mode function w(m, n) at a point of the unit plate. */
export function modePotential(m: number, n: number, x: number, y: number): number {
  const p = Math.PI;
  return (
    Math.cos(n * p * x) * Math.cos(m * p * y) -
    Math.cos(m * p * x) * Math.cos(n * p * y)
  );
}

/** ∂w/∂x and ∂w/∂y at a point. */
export function modeGradient(
  m: number,
  n: number,
  x: number,
  y: number,
): readonly [number, number] {
  const p = Math.PI;
  const sx = Math.sin(n * p * x);
  const cx = Math.cos(n * p * x);
  const sy = Math.sin(m * p * y);
  const cy = Math.cos(m * p * y);
  const sX = Math.sin(m * p * x);
  const cX = Math.cos(m * p * x);
  const sY = Math.sin(n * p * y);
  const cY = Math.cos(n * p * y);
  return [
    -n * p * sx * cy + m * p * sX * cY,
    -m * p * cx * sy + n * p * cX * sY,
  ];
}

/**
 * The mode table: one entry per distinct m² + n², m < n, m, n ≤ maxIndex.
 *
 * m² + n² is not injective — (1, 8) and (4, 7) both give 65 — and the two
 * figures are different. v1 keeps the pair with the smallest m (then the
 * smallest n) and records the degeneracy rather than hiding it.
 */
export function buildModeTable(maxIndex = MAX_INDEX, hzPerUnit = PLATE_HZ): Mode[] {
  const bySum = new Map<number, Mode>();
  for (let m = 1; m <= maxIndex; m++) {
    for (let n = m + 1; n <= maxIndex; n++) {
      const s = m * m + n * n;
      if (bySum.has(s)) continue;
      bySum.set(s, { m, n, s, hz: s * hzPerUnit });
    }
  }
  return [...bySum.values()].sort((a, b) => a.s - b.s);
}

/** Every (m, n) pair that shares a given sum of squares. Reported, not used. */
export function degeneratePairs(s: number, maxIndex = MAX_INDEX): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let m = 1; m <= maxIndex; m++) {
    for (let n = m + 1; n <= maxIndex; n++) {
      if (m * m + n * n === s) out.push([m, n]);
    }
  }
  return out;
}

export interface ModeMatch {
  readonly index: number;
  readonly mode: Mode;
  /** Absolute distance from the requested frequency, in Hz. */
  readonly detuneHz: number;
}

/** The table entry closest to a frequency. Below/above the table clamps. */
export function nearestMode(table: readonly Mode[], hz: number): ModeMatch {
  if (table.length === 0) throw new Error("nearestMode: empty table");
  let lo = 0;
  let hi = table.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    // table[mid] is defined for 0 <= mid < length
    const entry = table[mid] as Mode;
    if (entry.hz < hz) lo = mid + 1;
    else hi = mid;
  }
  const at = table[lo] as Mode;
  const prev = lo > 0 ? (table[lo - 1] as Mode) : undefined;
  const pick =
    prev !== undefined && Math.abs(prev.hz - hz) <= Math.abs(at.hz - hz)
      ? { mode: prev, index: lo - 1 }
      : { mode: at, index: lo };
  return { ...pick, detuneHz: hz - pick.mode.hz };
}

/**
 * How much a secondary mode contributes to the blend.
 *
 * True linear superposition of three driven modes washes the nodal lines out.
 * The display keeps the dominant figure legible by capping the others here.
 * This is a rendering decision and the explain panel says so.
 */
export const SECONDARY_GAIN = 0.35;

export interface Blend {
  /** Table indices, strongest first. */
  readonly indices: readonly number[];
  /** Weights in [0, 1], summing to 1, strongest first. */
  readonly weights: readonly number[];
}

/**
 * Map spectral peaks to a weighted set of table modes.
 *
 * The strongest peak picks its nearest mode. Each other peak adds its own
 * nearest mode (if different), scaled by amp/strongest and by SECONDARY_GAIN.
 * Weights are then normalised, so the result is a convex combination.
 */
export function blendForPeaks(
  peaks: readonly Peak[],
  table: readonly Mode[],
  maxModes = 3,
): Blend | null {
  const usable = peaks.filter((p) => Number.isFinite(p.hz) && p.hz > 0 && p.amp > 0);
  if (usable.length === 0) return null;
  const sorted = [...usable].sort((a, b) => b.amp - a.amp);
  const strongest = sorted[0] as Peak;

  const acc = new Map<number, number>();
  const add = (index: number, weight: number): void => {
    acc.set(index, (acc.get(index) ?? 0) + weight);
  };

  add(nearestMode(table, strongest.hz).index, 1);

  let added = 1;
  for (const peak of sorted.slice(1)) {
    if (added >= maxModes) break;
    const index = nearestMode(table, peak.hz).index;
    if (acc.has(index)) continue;
    const relative = Math.min(1, peak.amp / strongest.amp);
    add(index, SECONDARY_GAIN * relative);
    added += 1;
  }

  const entries = [...acc.entries()].sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  return {
    indices: entries.map(([i]) => i),
    weights: entries.map(([, w]) => w / total),
  };
}

/** The blended potential at a point: Σ weightᵢ · w(mᵢ, nᵢ, x, y). */
export function blendedPotential(
  modes: readonly Mode[],
  weights: readonly number[],
  x: number,
  y: number,
): number {
  let total = 0;
  for (let i = 0; i < modes.length; i++) {
    const mode = modes[i] as Mode;
    total += (weights[i] ?? 0) * modePotential(mode.m, mode.n, x, y);
  }
  return total;
}

/** The blended gradient at a point. */
export function blendedGradient(
  modes: readonly Mode[],
  weights: readonly number[],
  x: number,
  y: number,
): readonly [number, number] {
  let gx = 0;
  let gy = 0;
  for (let i = 0; i < modes.length; i++) {
    const mode = modes[i] as Mode;
    const g = modeGradient(mode.m, mode.n, x, y);
    const w = weights[i] ?? 0;
    gx += w * g[0];
    gy += w * g[1];
  }
  return [gx, gy];
}

/** Deterministic PRNG (mulberry32). Same seed, same layout. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Initial particle positions from a seed: uniform over the plate. */
export function seedPositions(count: number, seed: number): Float32Array {
  const rand = mulberry32(seed);
  const out = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    out[i * 2] = 0.02 + rand() * 0.96;
    out[i * 2 + 1] = 0.02 + rand() * 0.96;
  }
  return out;
}
