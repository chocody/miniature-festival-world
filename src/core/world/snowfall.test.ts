// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_SNOW_TIERS } from "@/config/performance.config";
import { createMoteFrameOut } from "./moteFan";
import { prepareSnowFlakeAnchors, resolveSnowfallSettings, snowFlakeFrameInto, type SnowfallSpec } from "./snowfall";

const SPEC: SnowfallSpec = { volumeRadius: 6, topHeight: 6, fallPeriodMs: 12000, swayRadius: 0.1, swayPeriodMs: 5000, flakeRadius: 0.05 };
const ANCHOR = { x: 1, z: 2, fallPhase: 0, swayPhase: 0 };

describe("snowfall (MFW-123)", () => {
  it("SF1 settings: tier and reduced motion", () => {
    for (const tier of ["HIGH", "MEDIUM"] as const) {
      const t = CHRISTMAS_SNOW_TIERS[tier];
      expect(resolveSnowfallSettings(tier, false)).toEqual({ tier, flakeCount: t.flakeCount, falling: true, idleRedrawIntervalMs: t.idleRedrawIntervalMs });
      expect(resolveSnowfallSettings(tier, true)).toEqual({ tier, flakeCount: t.flakeCount, falling: false, idleRedrawIntervalMs: null });
    }
    for (const rm of [false, true]) {
      expect(resolveSnowfallSettings("LOW", rm)).toEqual({ tier: "LOW", flakeCount: 0, falling: false, idleRedrawIntervalMs: null });
    }
    expect(Object.isFrozen(resolveSnowfallSettings("HIGH", false))).toBe(true);
  });

  it("SF2 anchors", () => {
    expect(prepareSnowFlakeAnchors(0, SPEC)).toEqual([]);
    const a = prepareSnowFlakeAnchors(96, SPEC);
    expect(a).toHaveLength(96);
    for (const f of a) {
      expect(Math.hypot(f.x, f.z)).toBeLessThanOrEqual(SPEC.volumeRadius + 1e-9);
      for (const p of [f.fallPhase, f.swayPhase]) {
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThan(1);
      }
      expect(Object.isFrozen(f)).toBe(true);
    }
    expect(Object.isFrozen(a)).toBe(true);
    expect(prepareSnowFlakeAnchors(96, SPEC)).toEqual(a);
    for (const bad of [-1, 1.5, NaN]) expect(() => prepareSnowFlakeAnchors(bad, SPEC)).toThrow(RangeError);
  });

  it("SF3 frame: static and falling branches", () => {
    const out = createMoteFrameOut();
    const at = (t: number, animated: boolean) => ({ ...snowFlakeFrameInto(ANCHOR, t, animated, 0, SPEC, out) });
    const s0 = at(0, false);
    expect(at(123456, false)).toEqual(s0);
    expect(s0.y).toBeCloseTo(6, 9);
    expect(s0.x).toBeCloseTo(1.1, 9);
    expect(s0.z).toBeCloseTo(2, 9);
    expect(s0.radius).toBe(0.05);
    expect(at(3000, true).y).toBeCloseTo(4.5, 9);
    const late = at(11999, true).y;
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThan(0.01);
    expect(at(12000, true).y).toBeCloseTo(6, 9);
    for (const t of [0, 777, 3000, 9999]) {
      const f = at(t, true);
      expect(Math.abs(Math.hypot(f.x - 1, f.z - 2) - 0.1)).toBeLessThan(1e-9);
    }
    expect(snowFlakeFrameInto(ANCHOR, 5, true, 0, SPEC, out)).toBe(out);
    for (const bad of [NaN, Infinity]) expect(() => snowFlakeFrameInto(ANCHOR, bad, true, 0, SPEC, out)).toThrow(RangeError);
  });
});
