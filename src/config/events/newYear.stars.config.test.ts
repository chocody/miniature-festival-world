import { describe, expect, it } from "vitest";
import { LIVING_WORLD_TIERS, QUALITY_TIERS } from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { skySlots } from "@/core/world/constellationSky";
import { NEW_YEAR_SKY_BACKDROP } from "./newYear.scene.config";
import { NEW_YEAR_SKY, SKY_STAR_HIT_RADIUS } from "./newYear.sky.config";
import {
  NEW_YEAR_STAR_TIERS,
  SKY_STAR_GLOW,
  SKY_STAR_WORLD_RADIUS,
  SKY_STAR_WORLD_SCALE,
  STAR_BATCH_CAPACITY,
  STAR_SIZE_RANGE,
  STAR_TWINKLE,
  STAR_TWINKLE_PHASE_STEP,
} from "./newYear.stars.config";

describe("newYear.stars.config (MFW-138)", () => {
  it("WSTC1 tiers equal the DRAFT values; intervals are the living-world ones; record and tiers frozen", () => {
    expect(NEW_YEAR_STAR_TIERS).toEqual({
      HIGH: { lod: "medium", renderedZoneMax: 5, twinkle: true, idleRedrawIntervalMs: 50 },
      MEDIUM: { lod: "medium", renderedZoneMax: 5, twinkle: true, idleRedrawIntervalMs: 67 },
      LOW: { lod: "low", renderedZoneMax: 1, twinkle: false, idleRedrawIntervalMs: null },
    });
    for (const t of QUALITY_TIERS) {
      expect(NEW_YEAR_STAR_TIERS[t].idleRedrawIntervalMs).toBe(LIVING_WORLD_TIERS[t].idleRedrawIntervalMs);
      expect(Object.isFrozen(NEW_YEAR_STAR_TIERS[t])).toBe(true);
    }
    expect(Object.isFrozen(NEW_YEAR_STAR_TIERS)).toBe(true);
  });

  it("WSTC2 each renderedZoneMax is an odd integer in [1, 2r + 1]; the batch capacity is 400", () => {
    for (const t of QUALITY_TIERS) {
      const max = NEW_YEAR_STAR_TIERS[t].renderedZoneMax;
      expect(Number.isInteger(max)).toBe(true);
      expect(max % 2).toBe(1);
      expect(max).toBeGreaterThanOrEqual(1);
      expect(max).toBeLessThanOrEqual(2 * ZONE_STREAM_LOAD_RADIUS + 1);
    }
    expect(STAR_BATCH_CAPACITY).toBe(400);
  });

  it("WSTC3 a small star inside its hit area (MFW-178): the largest is at most half the smallest slot spacing; the scale is 0.140625", () => {
    expect(SKY_STAR_WORLD_RADIUS).toBe(SKY_STAR_HIT_RADIUS * 0.45);
    expect(STAR_SIZE_RANGE).toEqual({ min: 0.8, max: 1.25 });
    expect(Object.isFrozen(STAR_SIZE_RANGE)).toBe(true);
    expect(SKY_STAR_WORLD_RADIUS * STAR_SIZE_RANGE.max).toBeLessThan(SKY_STAR_HIT_RADIUS);
    // The smallest star is still several times the largest background star.
    expect(SKY_STAR_WORLD_RADIUS * STAR_SIZE_RANGE.min).toBeGreaterThan(4 * NEW_YEAR_SKY_BACKDROP.starRadius);
    const slots = skySlots(NEW_YEAR_SKY);
    let min = Number.POSITIVE_INFINITY;
    for (let i = 0; i < slots.length; i++) {
      for (let j = 0; j < slots.length; j++) {
        const dx = (slots[i].u - slots[j].u) * NEW_YEAR_SKY.zoneWidth;
        const dy = (slots[i].v - slots[j].v) * NEW_YEAR_SKY.zoneHeight;
        if (j > i) min = Math.min(min, Math.hypot(dx, dy)); // same zone
        min = Math.min(min, Math.hypot(dx, dy + NEW_YEAR_SKY.rowPitch)); // the zone above
      }
    }
    expect(SKY_STAR_HIT_RADIUS).toBeLessThanOrEqual(min / 2);
    expect(SKY_STAR_WORLD_SCALE).toBe(0.140625);
  });

  it("WSTC5 the glow is the DRAFT value (MFW-178)", () => {
    expect(SKY_STAR_GLOW).toEqual({ brightness: 1.7, emissive: "#FFDFA0", emissiveIntensity: 0.3 });
    expect(Object.isFrozen(SKY_STAR_GLOW)).toBe(true);
  });

  it("WSTC4 the twinkle is 2300 ms down to 0.55; the phase step is the golden-ratio conjugate", () => {
    expect(STAR_TWINKLE).toEqual({ periodMs: 2300, minScale: 0.55 });
    expect(STAR_TWINKLE.minScale).toBeGreaterThan(0);
    expect(STAR_TWINKLE.minScale).toBeLessThan(1);
    expect(Object.isFrozen(STAR_TWINKLE)).toBe(true);
    expect(Math.abs(STAR_TWINKLE_PHASE_STEP - 0.6180339887)).toBeLessThan(1e-10);
  });
});
