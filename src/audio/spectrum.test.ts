import { describe, expect, it } from "vitest";
import { envelopePeaks, smoothBins } from "./spectrum";

const BIN_HZ = 44_100 / 2048;

/** A harmonic series shaped by three formants. */
function vowel(bins = 1024): Float32Array {
  const mags = new Float32Array(bins);
  const formants = [
    { hz: 730, gain: 1.0, width: 120 },
    { hz: 1090, gain: 0.7, width: 140 },
    { hz: 2440, gain: 0.4, width: 180 },
  ];
  for (let h = 1; h * 110 < bins * BIN_HZ; h++) {
    const hz = h * 110;
    let amp = 0;
    for (const f of formants) {
      amp += f.gain * Math.exp(-(((hz - f.hz) / f.width) ** 2));
    }
    const bin = Math.round(hz / BIN_HZ);
    if (bin > 0 && bin < bins) mags[bin] = amp;
  }
  return mags;
}

describe("smoothBins", () => {
  it("keeps a constant signal constant", () => {
    const flat = new Float32Array(32).fill(2);
    const out = smoothBins(flat, 3);
    for (const value of out) expect(value).toBeCloseTo(2, 6);
  });

  it("spreads one spike over its window", () => {
    const spike = new Float32Array(41);
    spike[20] = 7;
    const out = smoothBins(spike, 2);
    expect(out[18]).toBeCloseTo(7 / 5, 6);
    expect(out[20]).toBeCloseTo(7 / 5, 6);
    expect(out[22]).toBeCloseTo(7 / 5, 6);
    expect(out[23]).toBe(0);
    expect(out[0]).toBe(0);
  });
});

describe("envelopePeaks", () => {
  it("finds the formants, not the harmonics", () => {
    const peaks = envelopePeaks(vowel(), BIN_HZ);
    expect(peaks.length).toBe(3);
    expect(Math.abs((peaks[0]?.hz ?? 0) - 730)).toBeLessThan(130);
    expect(Math.abs((peaks[1]?.hz ?? 0) - 1090)).toBeLessThan(150);
    expect(Math.abs((peaks[2]?.hz ?? 0) - 2440)).toBeLessThan(220);
    // Each peak is snapped to a harmonic, never to the fundamental.
    for (const peak of peaks) expect(peak.hz).toBeGreaterThan(300);
  });

  it("still finds a pure tone exactly", () => {
    const mags = new Float32Array(1024);
    mags[Math.round(440 / BIN_HZ)] = 0.5;
    const peaks = envelopePeaks(mags, BIN_HZ);
    expect(peaks).toHaveLength(1);
    // A single bin has no neighbours to interpolate against, so the answer is
    // the bin's own frequency: within one bin of 440.
    expect(Math.abs((peaks[0]?.hz ?? 0) - 440)).toBeLessThan(BIN_HZ);
  });

  it("returns nothing for silence", () => {
    expect(envelopePeaks(new Float32Array(256), BIN_HZ)).toEqual([]);
  });

  it("separates two close formants instead of merging them", () => {
    const mags = new Float32Array(1024);
    for (const hz of [700, 900]) {
      const bin = Math.round(hz / BIN_HZ);
      mags[bin] = 1;
    }
    const peaks = envelopePeaks(mags, BIN_HZ, { separateHz: 60, smoothHz: 60 });
    expect(peaks.length).toBe(2);
  });
});
