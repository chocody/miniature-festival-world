// @vitest-environment node
import { describe, expect, it } from "vitest";
import { QUALITY_TIERS } from "@/config/performance.config";
import { ORNAMENT_HERO_LOD, ORNAMENT_LODS, ORNAMENT_MODEL_RADIUS } from "@/config/ornamentModels.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import {
  ORNAMENT_BATCH_CAPACITY,
  ORNAMENT_BODY_MATERIALS,
  ORNAMENT_DEFAULT_HOOK,
  ORNAMENT_TIERS,
  TREE_ORNAMENT_LOW_MAX_TRIANGLES,
  TREE_RENDERED_BAND_MAX,
} from "./christmas.ornaments.config";

describe("Christmas tree ornaments config (MFW-104, DRAFT row 64)", () => {
  it("OC1 pins every value and every object is frozen", () => {
    expect(TREE_RENDERED_BAND_MAX).toEqual({ HIGH: 5, MEDIUM: 5, LOW: 1 });
    expect(ORNAMENT_TIERS).toEqual({
      HIGH: { lod: "medium", bodyMaterial: "standard" },
      MEDIUM: { lod: "medium", bodyMaterial: "standard" },
      LOW: { lod: "low", bodyMaterial: "lambert" },
    });
    expect(ORNAMENT_BODY_MATERIALS).toEqual(["standard", "lambert"]);
    expect(Object.isFrozen(ORNAMENT_BODY_MATERIALS)).toBe(true);
    expect(ORNAMENT_BATCH_CAPACITY).toBe(400);
    expect(TREE_ORNAMENT_LOW_MAX_TRIANGLES).toBe(24_000);
    expect(ORNAMENT_DEFAULT_HOOK).toEqual({ x: 0, y: ORNAMENT_MODEL_RADIUS, z: 0 });
    for (const o of [TREE_RENDERED_BAND_MAX, ORNAMENT_TIERS, ORNAMENT_DEFAULT_HOOK, ...Object.values(ORNAMENT_TIERS)]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
  });

  it("OC2 each tier LOD is a tree LOD (never the hero LOD)", () => {
    for (const t of QUALITY_TIERS) {
      expect(ORNAMENT_LODS).toContain(ORNAMENT_TIERS[t].lod);
      expect(ORNAMENT_TIERS[t].lod).not.toBe(ORNAMENT_HERO_LOD);
    }
  });

  it("OC3 the ornament bands of a tier fit in the streamed window", () => {
    for (const t of QUALITY_TIERS) {
      expect(Number.isInteger(TREE_RENDERED_BAND_MAX[t])).toBe(true);
      expect(TREE_RENDERED_BAND_MAX[t]).toBeGreaterThanOrEqual(1);
      expect(TREE_RENDERED_BAND_MAX[t]).toBeLessThanOrEqual(2 * ZONE_STREAM_LOAD_RADIUS + 1);
    }
  });
});
