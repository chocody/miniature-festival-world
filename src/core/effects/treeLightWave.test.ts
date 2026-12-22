// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE_LIGHT_WAVE as SPEC } from "@/config/events/christmas.lights.config";
import { cancelTreeLightWave, createTreeLightWave, startTreeLightWave, stepTreeLightWave, treeLightBoost } from "./treeLightWave";

const T0 = 5_000;

describe("tree light wave (MFW-169)", () => {
  it("TW1 idle: no light and no frames", () => {
    const w = createTreeLightWave();
    expect(stepTreeLightWave(w, T0, SPEC)).toBe(false);
    expect(treeLightBoost(w, 0, SPEC)).toBe(0);
  });

  it("TW2 the crest climbs from below the lowest light to above the highest and the wave ends dark", () => {
    const w = createTreeLightWave();
    expect(startTreeLightWave(w, 2, 10, false, SPEC)).toBe(true);
    expect(stepTreeLightWave(w, T0, SPEC)).toBe(true);
    for (const y of [2, 6, 10]) expect(treeLightBoost(w, y, SPEC)).toBe(0); // starts dark
    const peakAt = new Map<number, { t: number; v: number }>();
    let crest = w.crestY;
    for (let t = 10; t < SPEC.durationMs; t += 10) {
      expect(stepTreeLightWave(w, T0 + t, SPEC)).toBe(true);
      expect(w.crestY).toBeGreaterThan(crest);
      crest = w.crestY;
      for (const y of [2, 6, 10]) {
        const v = treeLightBoost(w, y, SPEC);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        if (v > (peakAt.get(y)?.v ?? 0)) peakAt.set(y, { t, v });
      }
    }
    for (const p of peakAt.values()) expect(p.v).toBeGreaterThan(0.95);
    expect(peakAt.get(2)!.t).toBeLessThan(peakAt.get(6)!.t);
    expect(peakAt.get(6)!.t).toBeLessThan(peakAt.get(10)!.t);
    for (const y of [2, 6, 10]) expect(treeLightBoost(w, y, SPEC)).toBeLessThan(0.01);
    expect(stepTreeLightWave(w, T0 + SPEC.durationMs, SPEC)).toBe(false);
    expect(w.kind).toBe("idle");
    expect(treeLightBoost(w, 10, SPEC)).toBe(0);
  });

  it("TW3 one wave at a time; a bad range starts nothing; cancel ends it", () => {
    const w = createTreeLightWave();
    expect(startTreeLightWave(w, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, false, SPEC)).toBe(false);
    expect(startTreeLightWave(w, 0, Number.NaN, false, SPEC)).toBe(false);
    expect(startTreeLightWave(w, 0, 4, false, SPEC)).toBe(true);
    stepTreeLightWave(w, T0, SPEC);
    expect(startTreeLightWave(w, 100, 200, false, SPEC)).toBe(false);
    expect(w.toY).toBe(4 + SPEC.tailLength);
    cancelTreeLightWave(w);
    expect(stepTreeLightWave(w, T0 + 1, SPEC)).toBe(false);
    expect(startTreeLightWave(w, 0, 4, false, SPEC)).toBe(true);
  });

  it("TW4 reduced motion: every light is equally brighter for staticMs, nothing moves", () => {
    const w = createTreeLightWave();
    startTreeLightWave(w, 0, 8, true, SPEC);
    for (const t of [0, SPEC.staticMs / 2, SPEC.staticMs - 1]) {
      expect(stepTreeLightWave(w, T0 + t, SPEC)).toBe(true);
      for (const y of [-5, 0, 4, 8, 50]) expect(treeLightBoost(w, y, SPEC)).toBe(SPEC.staticBoost);
    }
    expect(stepTreeLightWave(w, T0 + SPEC.staticMs, SPEC)).toBe(false);
    expect(treeLightBoost(w, 4, SPEC)).toBe(0);
  });
});
