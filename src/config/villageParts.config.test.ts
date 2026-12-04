// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  HOUSE_FACADE,
  HOUSE_SHELL_MATERIAL,
  LOY_KRATHONG_RIVER_FOLIAGE_DEFINITION,
  RIVER_ENVIRONMENT_PARTS,
  RIVER_FOLIAGE_PARTS,
  RIVER_HOUSE_BODY_PARTS,
} from "@/config/events/loyKrathong.river.config";
import { VILLAGER_MATERIAL as LIFE_VILLAGER_MATERIAL, VILLAGER_PARTS as LIFE_VILLAGER_PARTS } from "@/config/events/loyKrathong.life.config";
import {
  VILLAGE_FOLIAGE_PARTS,
  VILLAGE_HOUSE_BODY_PART,
  VILLAGE_HOUSE_BODY_PARTS,
  VILLAGE_HOUSE_ROOF_GEOMETRY,
  VILLAGE_HOUSE_ROOF_Y_OFFSET,
  VILLAGE_HOUSE_SHELL_MATERIAL,
  VILLAGE_HOUSE_WINDOW_PART,
  VILLAGE_HOUSE_WINDOWS,
  VILLAGE_LAMP_HEAD_PART,
  VILLAGE_LAMP_POST_PART,
  VILLAGE_LEAF_CLUMP_PART,
  VILLAGE_TREE_TRUNK_PART,
  VILLAGER_MATERIAL,
  VILLAGER_PARTS,
} from "./villageParts.config";

/* MFW-105: the Loy configs reference the moved village parts — the same objects, so Loy behaviour is unchanged. */
describe("village parts (MFW-105)", () => {
  it("VP1 every Loy entry is its VILLAGE_* counterpart (identity)", () => {
    expect(RIVER_ENVIRONMENT_PARTS.houseBody).toBe(VILLAGE_HOUSE_BODY_PART);
    expect(RIVER_ENVIRONMENT_PARTS.houseWindow).toBe(VILLAGE_HOUSE_WINDOW_PART);
    expect(RIVER_ENVIRONMENT_PARTS.treeTrunk).toBe(VILLAGE_TREE_TRUNK_PART);
    expect(RIVER_ENVIRONMENT_PARTS.leafClump).toBe(VILLAGE_LEAF_CLUMP_PART);
    expect(RIVER_ENVIRONMENT_PARTS.lampPost).toBe(VILLAGE_LAMP_POST_PART);
    expect(RIVER_ENVIRONMENT_PARTS.lampHead).toBe(VILLAGE_LAMP_HEAD_PART);
    expect(RIVER_HOUSE_BODY_PARTS).toBe(VILLAGE_HOUSE_BODY_PARTS);
    expect(RIVER_FOLIAGE_PARTS.FULL.treeTrunk).toBe(VILLAGE_TREE_TRUNK_PART);
    expect(RIVER_FOLIAGE_PARTS.FULL.leafClump).toBe(VILLAGE_LEAF_CLUMP_PART);
    expect(RIVER_FOLIAGE_PARTS.LIGHT.treeTrunk).toBe(VILLAGE_FOLIAGE_PARTS.LIGHT.treeTrunk);
    expect(RIVER_FOLIAGE_PARTS.LIGHT.leafClump).toBe(VILLAGE_FOLIAGE_PARTS.LIGHT.leafClump);
    expect(LIFE_VILLAGER_PARTS).toBe(VILLAGER_PARTS);
    expect(LIFE_VILLAGER_MATERIAL).toBe(VILLAGER_MATERIAL);
    expect(HOUSE_SHELL_MATERIAL).toBe(VILLAGE_HOUSE_SHELL_MATERIAL);
    expect(HOUSE_FACADE.windows).toBe(VILLAGE_HOUSE_WINDOWS);
    expect(LOY_KRATHONG_RIVER_FOLIAGE_DEFINITION.clumpLumpAmplitude).toBe(VILLAGE_LEAF_CLUMP_PART.geometry.lumpAmplitude);
  });

  it("VP2 both Loy roofs draw the one roof geometry; LIGHT foliage shares the FULL material objects", () => {
    expect(RIVER_ENVIRONMENT_PARTS.houseRoof.geometry).toBe(VILLAGE_HOUSE_ROOF_GEOMETRY);
    expect(RIVER_ENVIRONMENT_PARTS.houseRoofGable.geometry).toBe(VILLAGE_HOUSE_ROOF_GEOMETRY);
    expect(RIVER_ENVIRONMENT_PARTS.houseRoof.yOffset).toBe(VILLAGE_HOUSE_ROOF_Y_OFFSET);
    expect(RIVER_ENVIRONMENT_PARTS.houseRoofGable.yOffset).toBe(VILLAGE_HOUSE_ROOF_Y_OFFSET);
    expect(VILLAGE_FOLIAGE_PARTS.LIGHT.treeTrunk.material).toBe(VILLAGE_FOLIAGE_PARTS.FULL.treeTrunk.material);
    expect(VILLAGE_FOLIAGE_PARTS.LIGHT.leafClump.material).toBe(VILLAGE_FOLIAGE_PARTS.FULL.leafClump.material);
    expect(VILLAGE_FOLIAGE_PARTS.FULL.treeTrunk).toBe(VILLAGE_TREE_TRUNK_PART);
    expect(VILLAGE_FOLIAGE_PARTS.FULL.leafClump).toBe(VILLAGE_LEAF_CLUMP_PART);
    expect(VILLAGE_HOUSE_BODY_PARTS.LITE.material).toBe(VILLAGE_HOUSE_BODY_PARTS.FULL.material);
    expect(VILLAGE_HOUSE_BODY_PARTS.FULL).toBe(VILLAGE_HOUSE_BODY_PART);
    for (const o of [VILLAGE_FOLIAGE_PARTS, VILLAGE_FOLIAGE_PARTS.FULL, VILLAGE_FOLIAGE_PARTS.LIGHT, VILLAGE_HOUSE_BODY_PARTS]) {
      expect(Object.isFrozen(o)).toBe(true);
    }
  });

  it("VP2b the moved values are the pre-move literals", () => {
    expect(VILLAGE_HOUSE_SHELL_MATERIAL).toEqual({ color: "#FFFFFF", roughness: 1, metalness: 0, flatShading: false, vertexColors: true });
    expect(VILLAGE_LAMP_POST_PART.geometry).toEqual({ kind: "cylinder", radiusTop: 0.025, radiusBottom: 0.025, height: 0.45, radialSegments: 8 });
    expect(VILLAGE_LEAF_CLUMP_PART.geometry).toEqual({ kind: "leafClump", detail: 1, lumpAmplitude: 0.12, seed: 1.7 });
    expect(VILLAGE_FOLIAGE_PARTS.LIGHT.leafClump.geometry).toEqual({ kind: "leafClump", detail: 0, lumpAmplitude: 0.12, seed: 1.7 });
    expect(VILLAGER_MATERIAL).toEqual({ color: VILLAGER_PARTS.hat.material.color, roughness: 1, metalness: 0, flatShading: false });
    expect(VILLAGER_PARTS.hat.material.flatShading).toBe(true);
  });
});
