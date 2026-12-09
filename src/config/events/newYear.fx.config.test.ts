// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FIREWORK_LOOK, FIREWORK_MIN_LAUNCH_INTERVAL_MS, LAMP_GLOW_LOOK } from "@/config/gimmicks.config";
import { LOOK_PALETTE } from "@/config/look.config";
import {
  NEW_YEAR_CONFETTI_LOOK,
  NEW_YEAR_CONFETTI_PALETTE,
  NEW_YEAR_LAUNCHPAD_MATERIAL,
  NEW_YEAR_LAUNCHPAD_PART,
  NEW_YEAR_LAUNCHPADS,
  NEW_YEAR_SCULPTURE_GLOW_INDEX,
  NEW_YEAR_SCULPTURE_GLOW_LOOK,
} from "./newYear.fx.config";

describe("newYear.fx.config (MFW-149)", () => {
  it("NFX1 frozen; 4 symmetric ascending angles; the values equal the spec table", () => {
    for (const o of [
      NEW_YEAR_LAUNCHPADS,
      NEW_YEAR_LAUNCHPADS.anglesDeg,
      NEW_YEAR_LAUNCHPAD_MATERIAL,
      NEW_YEAR_LAUNCHPAD_PART,
      NEW_YEAR_LAUNCHPAD_PART.geometry,
      NEW_YEAR_SCULPTURE_GLOW_LOOK,
      NEW_YEAR_CONFETTI_LOOK,
      NEW_YEAR_CONFETTI_PALETTE,
    ]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
    const a = NEW_YEAR_LAUNCHPADS.anglesDeg;
    expect(a).toHaveLength(4);
    for (let i = 0; i < a.length; i++) expect(a[i]).toBe(-a[a.length - 1 - i]);
    for (let i = 1; i < a.length; i++) expect(a[i]).toBeGreaterThan(a[i - 1]);
    expect(NEW_YEAR_LAUNCHPADS).toEqual({
      anglesDeg: [-65, -25, 25, 65],
      radius: 2.0,
      padRadius: 0.18,
      padHeight: 0.12,
      radialSegments: 12,
      clearance: 0.4,
    });
    expect(NEW_YEAR_LAUNCHPAD_MATERIAL).toEqual({ color: LOOK_PALETTE.flowerCoral, roughness: 1, metalness: 0, flatShading: false });
    expect(NEW_YEAR_LAUNCHPAD_PART).toEqual({
      geometry: { kind: "cylinder", radiusTop: 0.18, radiusBottom: 0.18, height: 0.12, radialSegments: 12 },
      material: NEW_YEAR_LAUNCHPAD_MATERIAL,
      yOffset: 0.06,
      yawOffsetRad: 0,
      castShadow: false,
      receiveShadow: false,
    });
    expect(NEW_YEAR_SCULPTURE_GLOW_INDEX).toBe(0);
    expect(NEW_YEAR_SCULPTURE_GLOW_LOOK).toEqual({
      color: "#FFC93C",
      peakIntensity: 0.8,
      durationMs: 2_400,
      attackMs: LAMP_GLOW_LOOK.attackMs,
      releaseMs: 700,
      flickerDepth: 0.25,
      flickerPeriodAMs: LAMP_GLOW_LOOK.flickerPeriodAMs,
      flickerPeriodBMs: LAMP_GLOW_LOOK.flickerPeriodBMs,
    });
    expect(NEW_YEAR_CONFETTI_LOOK).toEqual({
      durationMs: 2_600,
      startStaggerMs: 600,
      dropHeight: 1.6,
      fallDistance: 3.2,
      spreadX: 2.0,
      spreadZ: 0.5,
      pieceSize: 0.12,
      swayAmplitude: 0.12,
      swayPeriodMs: 1_100,
      spinPeriodMs: 900,
      shrinkShare: 0.2,
      reducedMotionHoldMs: FIREWORK_LOOK.reducedMotionHoldMs,
    });
  });

  it("NFX2 WCAG 2.3.1: the glow pulse, the confetti spin and sway stay at or below 3 flashes per second", () => {
    const g = NEW_YEAR_SCULPTURE_GLOW_LOOK;
    expect(g.flickerPeriodAMs).toBeGreaterThanOrEqual(FIREWORK_MIN_LAUNCH_INTERVAL_MS);
    expect(g.flickerPeriodBMs).toBeGreaterThanOrEqual(FIREWORK_MIN_LAUNCH_INTERVAL_MS);
    const c = NEW_YEAR_CONFETTI_LOOK;
    expect(c.spinPeriodMs).toBeGreaterThanOrEqual(2 * FIREWORK_MIN_LAUNCH_INTERVAL_MS); // a spinning card shows its face twice per turn
    expect(c.swayPeriodMs).toBeGreaterThanOrEqual(FIREWORK_MIN_LAUNCH_INTERVAL_MS);
  });

  it("NFX3 the stagger fits the life, the shrink share is a fraction, the hold is positive; the palette is the firework palette", () => {
    const c = NEW_YEAR_CONFETTI_LOOK;
    expect(c.startStaggerMs).toBeGreaterThan(0);
    expect(c.startStaggerMs).toBeLessThan(c.durationMs);
    expect(c.shrinkShare).toBeGreaterThan(0);
    expect(c.shrinkShare).toBeLessThan(1);
    expect(c.reducedMotionHoldMs).toBeGreaterThan(0);
    expect(NEW_YEAR_CONFETTI_PALETTE).toBe(FIREWORK_LOOK.palette);
  });
});
