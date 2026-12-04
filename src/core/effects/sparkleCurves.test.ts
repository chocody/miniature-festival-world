// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_HANG_SPARKLE_LOOK } from "@/config/events/christmas.hang.config";
import { createSparkleParticleFrame, sparkleDurationMs, writeSparkleParticleAt } from "./sparkleCurves";

const LOOK = CHRISTMAS_HANG_SPARKLE_LOOK;
const DIR = [0.6, 0.8, 0] as const;
const radius = (f: { dx: number; dy: number; dz: number }) => Math.hypot(f.dx, f.dy, f.dz);

describe("sparkleCurves (MFW-108)", () => {
  it("SPK1 the radius rises toward burstRadius, the size falls to 0; done at u ≥ 1 and at a negative age", () => {
    const f = createSparkleParticleFrame();
    let lastR = -1;
    let lastSize = Infinity;
    for (let i = 0; i < 10; i++) {
      const age = (i / 10) * LOOK.durationMs;
      writeSparkleParticleAt(age, false, LOOK, DIR[0], DIR[1], DIR[2], f);
      expect(f.done).toBe(false);
      const r = radius(f);
      expect(r).toBeGreaterThan(lastR);
      expect(r).toBeLessThanOrEqual(LOOK.burstRadius);
      expect(f.size).toBeLessThan(lastSize);
      lastR = r;
      lastSize = f.size;
    }
    writeSparkleParticleAt(LOOK.durationMs - 1e-6, false, LOOK, DIR[0], DIR[1], DIR[2], f);
    expect(radius(f)).toBeCloseTo(LOOK.burstRadius, 6);
    expect(f.size).toBeCloseTo(0, 6);
    for (const age of [LOOK.durationMs, LOOK.durationMs + 50, -1]) {
      writeSparkleParticleAt(age, false, LOOK, DIR[0], DIR[1], DIR[2], f);
      expect(f.done).toBe(true);
      expect(f.size).toBe(0);
    }
  });

  it("SPK2 reduced motion: a static burst at full radius and size during the hold, then done", () => {
    const a = writeSparkleParticleAt(0, true, LOOK, DIR[0], DIR[1], DIR[2], createSparkleParticleFrame());
    const b = writeSparkleParticleAt(LOOK.reducedMotionHoldMs - 1, true, LOOK, DIR[0], DIR[1], DIR[2], createSparkleParticleFrame());
    expect(b).toEqual(a);
    expect(a.done).toBe(false);
    expect(radius(a)).toBeCloseTo(LOOK.burstRadius, 12);
    expect(a.size).toBe(LOOK.particleSize);
    const c = writeSparkleParticleAt(LOOK.reducedMotionHoldMs, true, LOOK, DIR[0], DIR[1], DIR[2], createSparkleParticleFrame());
    expect(c.done).toBe(true);
  });

  it("SPK3 sparkleDurationMs = 700 / 600; the writer returns its out", () => {
    expect(sparkleDurationMs(LOOK, false)).toBe(700);
    expect(sparkleDurationMs(LOOK, true)).toBe(600);
    const out = createSparkleParticleFrame();
    expect(writeSparkleParticleAt(100, false, LOOK, 1, 0, 0, out)).toBe(out);
    expect(writeSparkleParticleAt(100, true, LOOK, 1, 0, 0, out)).toBe(out);
  });
});
