import { describe, expect, it } from "vitest";
import {
  MAX_INDEX,
  PLATE_HZ,
  SECONDARY_GAIN,
  blendForPeaks,
  blendedGradient,
  blendedPotential,
  buildModeTable,
  degeneratePairs,
  modeGradient,
  modePotential,
  mulberry32,
  nearestMode,
  seedPositions,
} from "./modes";

const table = buildModeTable();

describe("modePotential", () => {
  it("is antisymmetric in (m, n)", () => {
    for (const [x, y] of [[0.1, 0.7], [0.33, 0.42], [0.9, 0.05]] as const) {
      expect(modePotential(2, 5, x, y)).toBeCloseTo(-modePotential(5, 2, x, y), 12);
    }
  });

  it("is zero on a sampled point of every nodal line it claims", () => {
    // For m < n, x = y is a nodal line of w, because the two products cancel.
    for (let k = 1; k < 12; k++) {
      const t = k / 12;
      expect(Math.abs(modePotential(1, 7, t, t))).toBeLessThan(1e-9);
    }
  });

  it("agrees with central differences", () => {
    const h = 1e-6;
    for (const [m, n] of [[1, 7], [3, 6], [4, 9], [11, 12]] as const) {
      for (const [x, y] of [[0.17, 0.61], [0.5, 0.25], [0.83, 0.08]] as const) {
        const dx =
          (modePotential(m, n, x + h, y) - modePotential(m, n, x - h, y)) / (2 * h);
        const dy =
          (modePotential(m, n, x, y + h) - modePotential(m, n, x, y - h)) / (2 * h);
        const [gx, gy] = modeGradient(m, n, x, y);
        expect(gx).toBeCloseTo(dx, 4);
        expect(gy).toBeCloseTo(dy, 4);
      }
    }
  });
});

describe("mode table", () => {
  it("is sorted, unique and inside the index range", () => {
    expect(table.length).toBeGreaterThan(40);
    for (let i = 0; i < table.length; i++) {
      const mode = table[i]!;
      expect(mode.m).toBeGreaterThanOrEqual(1);
      expect(mode.n).toBeLessThanOrEqual(MAX_INDEX);
      expect(mode.m).toBeLessThan(mode.n);
      expect(mode.s).toBe(mode.m ** 2 + mode.n ** 2);
      expect(mode.hz).toBeCloseTo(mode.s * PLATE_HZ, 9);
      if (i > 0) expect(mode.s).toBeGreaterThan(table[i - 1]!.s);
    }
  });

  it("records the collisions instead of hiding them", () => {
    const collisions = table.filter((mode) => degeneratePairs(mode.s).length > 1);
    expect(collisions.length).toBeGreaterThan(0);
    const sixtyFive = collisions.find((mode) => mode.s === 65);
    expect(sixtyFive).toBeDefined();
    expect(degeneratePairs(65)).toEqual([[1, 8], [4, 7]]);
    // The canonical pair keeps the smallest m.
    expect([sixtyFive!.m, sixtyFive!.n]).toEqual([1, 8]);
  });

  it("puts 440 Hz on a documented mode, exactly", () => {
    const match = nearestMode(table, 440);
    expect(match.mode.s).toBe(50);
    expect([match.mode.m, match.mode.n]).toEqual([1, 7]);
    expect(Math.abs(match.detuneHz)).toBeLessThan(1e-6);
  });

  it("clamps below and above the table", () => {
    expect(nearestMode(table, 1).index).toBe(0);
    expect(nearestMode(table, 100_000).index).toBe(table.length - 1);
  });
});

describe("frequency → mode mapping", () => {
  it("advances monotonically through the table on a 200 → 1000 Hz sweep", () => {
    let last = -1;
    let changes = 0;
    for (let hz = 200; hz <= 1000; hz += 0.25) {
      const { index } = nearestMode(table, hz);
      expect(index).toBeGreaterThanOrEqual(last);
      if (index !== last) changes += 1;
      last = index;
    }
    expect(changes).toBeGreaterThan(10);
  });

  it("is the identity on nominal frequencies", () => {
    for (const mode of table) {
      expect(nearestMode(table, mode.hz).index).toBe(table.indexOf(mode));
    }
  });
});

describe("blending", () => {
  it("returns null when nothing is audible", () => {
    expect(blendForPeaks([], table)).toBeNull();
    expect(blendForPeaks([{ hz: 0, amp: 0 }], table)).toBeNull();
  });

  it("puts the dominant peak on its own mode, at full weight for a single peak", () => {
    const blend = blendForPeaks([{ hz: 440, amp: 1 }], table)!;
    expect(blend.indices).toEqual([nearestMode(table, 440).index]);
    expect(blend.weights[0]).toBeCloseTo(1, 12);
  });

  it("keeps a second mode weaker than the first and inside SECONDARY_GAIN", () => {
    const blend = blendForPeaks(
      [
        { hz: 440, amp: 1 },
        { hz: 900, amp: 0.9 },
      ],
      table,
    )!;
    expect(blend.indices.length).toBe(2);
    const [w0, w1] = blend.weights as [number, number];
    expect(w1).toBeLessThan(w0);
    expect(w1 / w0).toBeLessThanOrEqual(SECONDARY_GAIN + 1e-12);
    expect(w0 + w1).toBeCloseTo(1, 12);
  });

  it("never repeats a mode when two peaks land on it", () => {
    const blend = blendForPeaks(
      [
        { hz: 440, amp: 1 },
        { hz: 441, amp: 0.8 },
        { hz: 442, amp: 0.7 },
      ],
      table,
    )!;
    expect(new Set(blend.indices).size).toBe(blend.indices.length);
  });

  it("blends the potentials and gradients consistently", () => {
    const modes = [table[3]!, table[9]!];
    const weights = [0.8, 0.2];
    const [x, y] = [0.31, 0.62];
    const expected =
      0.8 * modePotential(modes[0]!.m, modes[0]!.n, x, y) +
      0.2 * modePotential(modes[1]!.m, modes[1]!.n, x, y);
    expect(blendedPotential(modes, weights, x, y)).toBeCloseTo(expected, 12);

    const g = blendedGradient(modes, weights, x, y);
    const g0 = modeGradient(modes[0]!.m, modes[0]!.n, x, y);
    const g1 = modeGradient(modes[1]!.m, modes[1]!.n, x, y);
    expect(g[0]).toBeCloseTo(0.8 * g0[0] + 0.2 * g1[0], 12);
    expect(g[1]).toBeCloseTo(0.8 * g0[1] + 0.2 * g1[1], 12);
  });
});

describe("seeding", () => {
  it("is deterministic", () => {
    const a = seedPositions(64, 42);
    const b = seedPositions(64, 42);
    expect([...a]).toEqual([...b]);
    expect([...seedPositions(64, 43)]).not.toEqual([...a]);
  });

  it("stays inside the plate", () => {
    const p = seedPositions(1000, 7);
    for (const v of p) expect(v).toBeGreaterThan(0);
    for (const v of p) expect(v).toBeLessThan(1);
  });

  it("matches the documented mulberry32 sequence", () => {
    const rand = mulberry32(1);
    expect(rand()).toBeCloseTo(0.6270739405881613, 12);
    expect(rand()).toBeCloseTo(0.002735721180215478, 12);
  });
});
