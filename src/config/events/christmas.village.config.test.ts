// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_PROP_BUDGET_LINES, QUALITY_TIERS } from "@/config/performance.config";
import {
  VILLAGE_FOLIAGE_PARTS,
  VILLAGE_HOUSE_ROOF_GEOMETRY,
  VILLAGE_HOUSE_ROOF_Y_OFFSET,
  VILLAGE_HOUSE_WINDOWS,
} from "@/config/villageParts.config";
import { CHRISTMAS_SNOW_MATERIAL } from "./christmas.look.config";
import { ORNAMENT_TIERS } from "./christmas.ornaments.config";
import { CHRISTMAS_TREE_LOOK } from "./christmas.scene.config";
import {
  CHRISTMAS_PINE_PARTS,
  CHRISTMAS_PROP_MODEL_EXTENTS,
  CHRISTMAS_PROP_WORLD_SCALE,
  CHRISTMAS_SNOWMAN_WORLD_HEIGHT,
  CHRISTMAS_SNOWY_ROOF_PART,
  CHRISTMAS_INNER_RING_COUNTS,
  CHRISTMAS_VILLAGE,
  CHRISTMAS_VILLAGE_TIERS,
} from "./christmas.village.config";

describe("christmas village config (MFW-105)", () => {
  it("VC1 tiers: villagers 6 / 4 / 0, prop LOD medium / medium / low, the ornament body program; frozen", () => {
    expect(CHRISTMAS_VILLAGE_TIERS).toEqual({
      HIGH: { villagerCount: 6, propLod: "medium", vertexColorMaterial: "standard" },
      MEDIUM: { villagerCount: 4, propLod: "medium", vertexColorMaterial: "standard" },
      LOW: { villagerCount: 0, propLod: "low", vertexColorMaterial: "lambert" },
    });
    expect(Object.isFrozen(CHRISTMAS_VILLAGE_TIERS)).toBe(true);
    for (const t of QUALITY_TIERS) {
      expect(CHRISTMAS_VILLAGE_TIERS[t].vertexColorMaterial).toBe(ORNAMENT_TIERS[t].bodyMaterial);
      expect(Object.isFrozen(CHRISTMAS_VILLAGE_TIERS[t])).toBe(true);
    }
  });

  it("VC2 counts 36 / 44 / 8 / 6 / 2 (16.19 inner rings + MFW-158 outer rings), snowmen match the budget line, hats on 1, 3, 5", () => {
    const C = CHRISTMAS_VILLAGE;
    expect([C.houses.length, C.pines.length, C.lamps.length, C.villagers.length, C.snowmen.length]).toEqual([36, 44, 8, 6, 2]);
    expect(CHRISTMAS_INNER_RING_COUNTS).toEqual({ houses: 8, pines: 8 });
    const v = { ...C, houses: C.houses.slice(0, 8), pines: C.pines.slice(0, 8) };
    expect(v.snowmen.length).toBe(CHRISTMAS_PROP_BUDGET_LINES.snowman_01.instances);
    expect(v.villagers.flatMap((p, i) => (p.hat ? [i] : []))).toEqual([1, 3, 5]);
    expect(v.houses.map((p) => p.angleDeg)).toEqual([22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5]);
    expect(v.pines.map((p) => p.angleDeg)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
    expect(v.lamps.map((p) => p.angleDeg)).toEqual([0, 45, 90, 135, 180, 225, 270, 315]);
    expect(v.villagers.map((p) => p.angleDeg)).toEqual([10, 70, 130, 190, 250, 310]);
    expect(v.snowmen.map((p) => p.angleDeg)).toEqual([35, 215]);
    expect(new Set(v.houses.map((p) => `${p.radius}/${p.scale}`))).toEqual(new Set(["4.5/1.3"]));
    expect(new Set(v.pines.map((p) => `${p.radius}/${p.scale}`))).toEqual(new Set(["5/1.3"]));
    expect(new Set(v.lamps.map((p) => `${p.radius}/${p.scale}`))).toEqual(new Set(["3.35/1.3"]));
    expect(new Set(v.villagers.map((p) => `${p.radius}/${p.scale}`))).toEqual(new Set(["2.85/1.3"]));
    expect(v.snowmen.every((p) => p.radius === 3.6 && p.scale === CHRISTMAS_PROP_WORLD_SCALE.snowman_01)).toBe(true);
    expect(v.houseWindows).toBe(VILLAGE_HOUSE_WINDOWS);
    expect(v.pineClumps).toEqual([
      { y: 0.45, radius: 0.3 },
      { y: 0.7, radius: 0.22 },
    ]);
    expect(v.pineSnowCap).toEqual({ y: 0.88, radius: 0.15 });
    expect(Object.isFrozen(C)).toBe(true);
    expect(Object.isFrozen(v.villagers)).toBe(true);
  });

  it("VC3 part identities: snowy roof, pine parts per variant with shared materials", () => {
    expect(CHRISTMAS_SNOWY_ROOF_PART).toEqual({
      geometry: VILLAGE_HOUSE_ROOF_GEOMETRY,
      material: CHRISTMAS_SNOW_MATERIAL,
      yOffset: VILLAGE_HOUSE_ROOF_Y_OFFSET,
      yawOffsetRad: 0,
      castShadow: true,
      receiveShadow: false,
    });
    expect(CHRISTMAS_SNOWY_ROOF_PART.geometry).toBe(VILLAGE_HOUSE_ROOF_GEOMETRY);
    expect(CHRISTMAS_SNOWY_ROOF_PART.material).toBe(CHRISTMAS_SNOW_MATERIAL);
    for (const v of ["FULL", "LIGHT"] as const) {
      const p = CHRISTMAS_PINE_PARTS[v];
      expect(p.trunk).toBe(VILLAGE_FOLIAGE_PARTS[v].treeTrunk);
      expect(p.clump.geometry).toBe(VILLAGE_FOLIAGE_PARTS[v].leafClump.geometry);
      expect(p.clump.material).toBe(CHRISTMAS_TREE_LOOK.foliage);
      expect(p.snowCap.geometry).toBe(VILLAGE_FOLIAGE_PARTS[v].leafClump.geometry);
      expect(p.snowCap.material).toBe(CHRISTMAS_SNOW_MATERIAL);
      expect(p.clump.castShadow).toBe(VILLAGE_FOLIAGE_PARTS[v].leafClump.castShadow);
    }
    expect(CHRISTMAS_PINE_PARTS.LIGHT.clump.material).toBe(CHRISTMAS_PINE_PARTS.FULL.clump.material);
    expect(CHRISTMAS_PINE_PARTS.LIGHT.snowCap.material).toBe(CHRISTMAS_PINE_PARTS.FULL.snowCap.material);
    expect(CHRISTMAS_PINE_PARTS.LIGHT.trunk.material).toBe(CHRISTMAS_PINE_PARTS.FULL.trunk.material);
  });

  it("VC4 prop world scales", () => {
    expect(CHRISTMAS_PROP_MODEL_EXTENTS).toEqual({
      snowman_01: { halfHeight: 0.943, horizontalRadius: 0.588 },
      gift_pile_01: { halfHeight: 0.526, horizontalRadius: 0.939 },
    });
    expect(CHRISTMAS_SNOWMAN_WORLD_HEIGHT).toBe(0.8);
    expect(CHRISTMAS_PROP_WORLD_SCALE.gift_pile_01).toBeCloseTo(0.4753, 4);
    expect(CHRISTMAS_PROP_WORLD_SCALE.snowman_01).toBeCloseTo(0.8 / 1.886, 12);
    expect(Object.isFrozen(CHRISTMAS_PROP_WORLD_SCALE)).toBe(true);
  });
  it("VC2b (MFW-158) the outer rings: houses 12 @ 6.6 and 16 @ 9.4, pines 16 @ 7.9 and 20 @ 10.8, all at the part scale", () => {
    const ring = (list: readonly { radius: number; scale: number }[], from: number, n: number) => list.slice(from, from + n);
    const radii = (list: readonly { radius: number; scale: number }[]) => [...new Set(list.map((p) => `${p.radius}/${p.scale}`))];
    expect(radii(ring(CHRISTMAS_VILLAGE.houses, 8, 12))).toEqual(["6.6/1.3"]);
    expect(radii(ring(CHRISTMAS_VILLAGE.houses, 20, 16))).toEqual(["9.4/1.3"]);
    expect(radii(ring(CHRISTMAS_VILLAGE.pines, 8, 16))).toEqual(["7.9/1.3"]);
    expect(radii(ring(CHRISTMAS_VILLAGE.pines, 24, 20))).toEqual(["10.8/1.3"]);
    expect(Object.isFrozen(CHRISTMAS_VILLAGE.houses)).toBe(true);
    expect(Object.isFrozen(CHRISTMAS_VILLAGE.pines)).toBe(true);
  });
});
