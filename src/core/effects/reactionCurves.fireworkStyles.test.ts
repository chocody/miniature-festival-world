import { describe, expect, it } from "vitest";
import { FIREWORK_LOOK, FIREWORK_SNOW_LOOK, FIREWORK_STARS_LOOK } from "@/config/gimmicks.config";
import {
  createRisingStarFrame,
  createSparkFrame,
  fireworkDurationMs,
  writeFireworkSparkAt,
  writeRisingStarAt,
  writeSnowSparkAt,
} from "./reactionCurves";

/* MFW-164: the Christmas snow spark and the New Year rising star curves (pure, allocation-free). */

describe("snow spark (MFW-164)", () => {
  it("RCS1 hidden before the burst; at the end of the burst it has fallen fallDistance more than the plain spark", () => {
    const a = createSparkFrame();
    const b = createSparkFrame();
    expect(writeSnowSparkAt(FIREWORK_LOOK.shellRiseMs - 1, false, 0, 1, 0, 0, a).visible).toBe(false);
    const age = FIREWORK_LOOK.shellRiseMs + FIREWORK_LOOK.burstMs * 0.9;
    writeFireworkSparkAt(age, false, 0, 1, 0, b);
    writeSnowSparkAt(age, false, 0, 1, 0, 0, a);
    expect(a.dy).toBeCloseTo(b.dy - FIREWORK_SNOW_LOOK.fallDistance * 0.9, 9);
    expect(Math.abs(a.dx - b.dx)).toBeLessThanOrEqual(FIREWORK_SNOW_LOOK.swayAmplitude * 0.9 + 1e-12);
    expect(a.size).toBeCloseTo(FIREWORK_LOOK.sparkSize * FIREWORK_SNOW_LOOK.sizeScale * (1 - 0.9 ** 3), 9);
  });

  it("RCS2 reduced motion: the static spark at sizeScale, no fall or sway", () => {
    const a = createSparkFrame();
    const b = createSparkFrame();
    for (const t of [0, FIREWORK_LOOK.reducedMotionHoldMs / 2]) {
      writeFireworkSparkAt(t, true, 1, 0, 0, b);
      writeSnowSparkAt(t, true, 1, 0, 0, 1.3, a);
      expect({ dx: a.dx, dy: a.dy, dz: a.dz }).toEqual({ dx: b.dx, dy: b.dy, dz: b.dz });
      expect(a.size).toBeCloseTo(b.size * FIREWORK_SNOW_LOOK.sizeScale, 12);
    }
  });
});

describe("rising star (MFW-164)", () => {
  const L = FIREWORK_STARS_LOOK;
  const span = fireworkDurationMs(false) - L.staggerMs;

  it("RST1 star 0 leaves at once and the last one staggerMs later; each rises monotonically and ends after its span", () => {
    const f = createRisingStarFrame();
    const n = 5;
    expect(writeRisingStarAt(1, false, 0, n, f).visible).toBe(true);
    expect(writeRisingStarAt(L.staggerMs - 1, false, n - 1, n, f).visible).toBe(false);
    expect(writeRisingStarAt(L.staggerMs + 1, false, n - 1, n, f).visible).toBe(true);
    let last = -Infinity;
    for (let t = 1; t < span; t += span / 20) {
      writeRisingStarAt(t, false, 2, n, f);
      const delay = (L.staggerMs * 2) / (n - 1);
      if (t < delay) continue;
      expect(f.dy).toBeGreaterThanOrEqual(last);
      expect(f.dy).toBeLessThanOrEqual(L.riseHeight);
      expect(Math.hypot(f.dx, f.dz)).toBeLessThanOrEqual(L.spread + 1e-12);
      expect(f.size).toBeLessThanOrEqual(L.size);
      last = f.dy;
    }
    expect(writeRisingStarAt(span, false, 0, n, f).visible).toBe(false);
    expect(writeRisingStarAt(fireworkDurationMs(false), false, n - 1, n, f).visible).toBe(false);
  });

  it("RST2 it twinkles: the size swings by about twinkleDepth over one period early in the flight", () => {
    const f = createRisingStarFrame();
    const sizes: number[] = [];
    for (let t = 0; t <= L.twinkleMs; t += L.twinkleMs / 16) sizes.push(writeRisingStarAt(t, false, 0, 1, f).size);
    const swing = (Math.max(...sizes) - Math.min(...sizes)) / L.size;
    expect(swing).toBeGreaterThan(L.twinkleDepth * 0.8);
  });

  it("RST3 reduced motion, count 0 or a bad index: nothing", () => {
    const f = createRisingStarFrame();
    expect(writeRisingStarAt(100, true, 0, 4, f)).toEqual({ dx: 0, dy: 0, dz: 0, size: 0, visible: false });
    expect(writeRisingStarAt(100, false, 0, 0, f).visible).toBe(false);
    expect(writeRisingStarAt(100, false, 4, 4, f).visible).toBe(false);
    expect(writeRisingStarAt(100, false, -1, 4, f).visible).toBe(false);
    expect(writeRisingStarAt(Number.NaN, false, 0, 4, f).visible).toBe(true); // a bad age counts as 0 (the first star has left)
  });
});
