import { describe, expect, it } from "vitest";
import { REGISTERS, TONES, registerById, toneById, voiceFor } from "./voices";

describe("registers", () => {
  it("rise in pitch and formant scale together", () => {
    const [low, mid, high] = REGISTERS;
    expect(low!.hz).toBeLessThan(mid!.hz);
    expect(mid!.hz).toBeLessThan(high!.hz);
    expect(low!.formantScale).toBeLessThan(mid!.formantScale);
    expect(mid!.formantScale).toBeLessThan(high!.formantScale);
  });

  it("keep the fundamental in a human range", () => {
    for (const register of REGISTERS) {
      expect(register.hz).toBeGreaterThan(60);
      expect(register.hz).toBeLessThan(260);
      expect(register.formantScale).toBeGreaterThan(0.8);
      expect(register.formantScale).toBeLessThan(1.25);
    }
  });
});

describe("tones", () => {
  it("order from loudest to quietest as warm, bright, soft, airy", () => {
    expect(toneById("warm").gain).toBeGreaterThan(toneById("bright").gain);
    expect(toneById("bright").gain).toBeGreaterThan(toneById("soft").gain);
    expect(toneById("soft").gain).toBeGreaterThan(toneById("airy").gain);
  });

  it("give the softer tones more air and less vibrato", () => {
    expect(toneById("airy").breath).toBeGreaterThan(toneById("soft").breath);
    expect(toneById("soft").breath).toBeGreaterThan(toneById("warm").breath);
    expect(toneById("airy").vibratoCents).toBeLessThan(toneById("warm").vibratoCents);
    expect(toneById("bright").tilt).toBeGreaterThan(toneById("soft").tilt);
  });

  it("stays inside sane synthesis ranges", () => {
    for (const tone of TONES) {
      expect(tone.gain).toBeGreaterThan(0.1);
      expect(tone.gain).toBeLessThanOrEqual(0.4);
      expect(tone.breath).toBeGreaterThan(0);
      expect(tone.breath).toBeLessThan(0.2);
      expect(tone.vibratoHz).toBeGreaterThan(2);
      expect(tone.vibratoHz).toBeLessThan(8);
      expect(Math.abs(tone.tilt)).toBeLessThanOrEqual(6);
    }
  });
});

describe("voiceFor", () => {
  it("combines a register and a tone", () => {
    const voice = voiceFor("low", "soft");
    expect(voice.hz).toBe(registerById("low").hz);
    expect(voice.formantScale).toBe(registerById("low").formantScale);
    expect(voice.gain).toBe(toneById("soft").gain);
    expect(voice.breath).toBe(toneById("soft").breath);
  });

  it("rejects an unknown id", () => {
    expect(() => registerById("nope" as never)).toThrow();
    expect(() => toneById("nope" as never)).toThrow();
  });
});
