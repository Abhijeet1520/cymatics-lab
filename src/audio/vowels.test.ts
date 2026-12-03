import { describe, expect, it } from "vitest";
import { CHANTS, chantById, formantsAt, type Chant } from "./vowels";

const om = chantById("om");

describe("chant presets", () => {
  it("has unique ids and a sane fundamental", () => {
    const ids = CHANTS.map((chant) => chant.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const chant of CHANTS) {
      expect(chant.hz).toBeGreaterThan(60);
      expect(chant.hz).toBeLessThan(200);
      expect(chant.cycle).toBeGreaterThan(1);
      expect(chant.keyframes.length).toBeGreaterThan(0);
    }
  });

  it("keeps every keyframe ordered, inside the cycle, and audible", () => {
    for (const chant of CHANTS) {
      let previous = -Infinity;
      for (const frame of chant.keyframes) {
        expect(frame.at).toBeGreaterThanOrEqual(0);
        expect(frame.at).toBeLessThan(1);
        expect(frame.at).toBeGreaterThan(previous);
        previous = frame.at;
        expect(frame.f1).toBeGreaterThan(150);
        expect(frame.f1).toBeLessThan(frame.f2);
        expect(frame.f2).toBeLessThan(frame.f3);
        expect(frame.f3).toBeLessThan(3200);
        expect(frame.amp).toBeGreaterThan(0);
        expect(frame.amp).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("formantsAt", () => {
  it("starts Om on the open vowel", () => {
    expect(formantsAt(om, 0).f1).toBeCloseTo(730, 6);
    expect(formantsAt(om, 0).f2).toBeCloseTo(1090, 6);
  });

  it("moves Om through u toward the nasal m", () => {
    const middle = formantsAt(om, 0.5);
    expect(middle.f1).toBeLessThan(350);
    expect(middle.f1).toBeGreaterThan(260);
    const closed = formantsAt(om, 0.8);
    expect(closed.f1).toBeLessThan(270);
    expect(closed.amp).toBeLessThan(0.75);
  });

  it("holds the o for most of the word", () => {
    // The u section runs from 0.3 to 0.74: at both ends of that plateau the
    // mouth is already on the o, and only the tail closes to m.
    expect(formantsAt(om, 0.32).f1).toBeLessThan(360);
    expect(formantsAt(om, 0.45).f1).toBeLessThan(330);
    expect(formantsAt(om, 0.6).f1).toBeLessThan(330);
    expect(formantsAt(om, 0.72).f1).toBeLessThan(330);
    expect(formantsAt(om, 0.72).f1).toBeGreaterThan(220);
  });

  it("wraps without a jump", () => {
    expect(formantsAt(om, 1).f1).toBeCloseTo(formantsAt(om, 0).f1, 6);
    expect(formantsAt(om, -0.1).f1).toBeCloseTo(formantsAt(om, 0.9).f1, 6);
  });

  it("is continuous across the whole cycle", () => {
    let previous = formantsAt(om, 0);
    for (let phase = 0.001; phase <= 1; phase += 0.001) {
      const next = formantsAt(om, phase);
      expect(Math.abs(next.f1 - previous.f1)).toBeLessThan(8);
      expect(Math.abs(next.f2 - previous.f2)).toBeLessThan(8);
      expect(Math.abs(next.f3 - previous.f3)).toBeLessThan(8);
      expect(Math.abs(next.amp - previous.amp)).toBeLessThan(0.03);
      previous = next;
    }
  });

  it("holds a steady vowel when there is only one frame", () => {
    const ah: Chant = chantById("ah");
    for (const phase of [0, 0.13, 0.5, 0.99]) {
      expect(formantsAt(ah, phase)).toEqual({ f1: 730, f2: 1090, f3: 2440, amp: 1 });
    }
  });

  it("wraps whole cycles and survives a bad phase", () => {
    const a = formantsAt(om, 2.25);
    const b = formantsAt(om, 0.25);
    expect(a.f1).toBeCloseTo(b.f1, 6);
    expect(formantsAt(om, Number.NaN)).toEqual(formantsAt(om, 0));
  });
});
