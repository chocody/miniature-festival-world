import { describe, expect, it } from "vitest";
import { EFFECT_POOL_CAPS, type RenderTier } from "@/config/performance.config";
import { NEW_YEAR_BACKGROUND_STAR_MATERIAL, NEW_YEAR_PLAZA } from "./newYear.look.config";
import {
  NEW_YEAR_STAR_FLIGHT_ORIGIN_Y,
  NEW_YEAR_STAR_MOTION,
  NEW_YEAR_STAR_SPARKLE_LOOK,
  NEW_YEAR_STAR_SPARKLE_MATERIAL,
  NEW_YEAR_STAR_SPARKLE_NAME,
  newYearStarTrailIntervalMs,
} from "./newYear.flight.config";

describe("newYear flight config (MFW-142)", () => {
  it("SFL6 the DRAFT values are the MFW-108 ones and frozen at every level", () => {
    const M = NEW_YEAR_STAR_MOTION;
    for (const o of [M, M.flight, M.move, M.swing, NEW_YEAR_STAR_SPARKLE_LOOK]) expect(Object.isFrozen(o)).toBe(true);
    expect(M).toEqual({
      flight: { durationMs: 800, outward: 1, lift: 0 },
      move: { durationMs: 500, hopHeight: 0.3 },
      swing: { amplitudeRad: 0.35, periodMs: 600, decayMs: 400, durationMs: 1200 },
    });
    expect(NEW_YEAR_STAR_SPARKLE_LOOK).toEqual({ durationMs: 700, burstRadius: 0.5, particleSize: 0.05, reducedMotionHoldMs: 600 });
    expect(NEW_YEAR_STAR_SPARKLE_NAME).toBe("new-year-star-sparkle");
  });

  it("SFL6 the material is the background-star one and the origin is the plaza floor", () => {
    expect(NEW_YEAR_STAR_SPARKLE_MATERIAL).toBe(NEW_YEAR_BACKGROUND_STAR_MATERIAL);
    expect(NEW_YEAR_STAR_FLIGHT_ORIGIN_Y).toBe(NEW_YEAR_PLAZA.groundY);
  });

  it("SFL6 the trail interval times the sparkle cap is one sparkle life, per tier", () => {
    for (const t of ["HIGH", "MEDIUM", "LOW"] as RenderTier[]) {
      expect(newYearStarTrailIntervalMs(t) * EFFECT_POOL_CAPS[t].sparkle).toBeCloseTo(NEW_YEAR_STAR_SPARKLE_LOOK.durationMs, 9);
    }
  });
});
