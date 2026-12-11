import { LOOK_PALETTE } from "@/config/look.config";
import type { MatteMaterialSpec, ScenePartSpec } from "@/config/scene.config";
import { VILLAGE_HOUSE_ROOF_GEOMETRY, VILLAGE_HOUSE_ROOF_Y_OFFSET, VILLAGE_HOUSE_WINDOWS } from "@/config/villageParts.config";
import {
  evenRingPlacements,
  type RingPlacement,
  type RingVillageDefinition,
  type RingVillagerPlacement,
} from "@/core/world/ringVillage";
import { NEW_YEAR_PLAZA } from "./newYear.look.config";

/*
 * MFW-136 (17.11) reuses the 16.19 rings around the New Year plaza: houses, pines, lamps and silhouette villagers, snow-free.
 * Three-free and React-free; every value is DRAFT (owner art review) unless marked technical.
 */

/** Instance scale of the reused village parts (houses, pines, lamps, villagers). DRAFT, the 16.19 value. */
export const NEW_YEAR_VILLAGE_PART_SCALE = 1.3;

/** The 16.19 rings: placement count and the angle of the first placement. DRAFT, the 16.19 rings. */
export const NEW_YEAR_VILLAGE_RINGS = Object.freeze({
  houses: Object.freeze({ count: 8, startDeg: 22.5 }),
  pines: Object.freeze({ count: 8, startDeg: 0 }),
  lamps: Object.freeze({ count: 8, startDeg: 0 }),
  villagers: Object.freeze({ count: 6, startDeg: 10 }),
});

/**
 * How far beyond NEW_YEAR_PLAZA.radius each ring sits. DRAFT: the 16.19 radii 3.35 / 4.5 / 5.0 minus the Christmas plaza radius 3.1.
 * Villagers stand on the ring-path centre, NEW_YEAR_PLAZA.radius - ringPath.width / 2.
 */
export const NEW_YEAR_VILLAGE_RING_OFFSETS = Object.freeze({ lamps: 0.25, houses: 1.4, pines: 1.9 });

/** Villagers that wear a hat (indices into the villager ring). DRAFT, the 16.19 value. */
export const NEW_YEAR_VILLAGER_HAT_INDICES: readonly number[] = Object.freeze([1, 3, 5]);

/**
 * Technical: the indices of the 8-rings left out because they would cover the newest sky zone, behind the "2027" (houses at
 * 157.5 and 202.5 degrees, pines at 135, 180 and 225). newYearVillageLayout.test.ts (NVL4) proves the gap is needed and minimal.
 */
export const NEW_YEAR_VILLAGE_SKY_GAP = Object.freeze({
  houses: Object.freeze([3, 4]),
  pines: Object.freeze([3, 4, 5]),
});

/**
 * MFW-165: the lamp left out of the 8-ring because its post would stand up through the middle of the "2027" sign at the back of the
 * plaza (the lamp at 180 degrees). Technical (follows from the sign spot).
 */
export const NEW_YEAR_VILLAGE_SIGN_GAP = Object.freeze({ lamps: Object.freeze([4]) });

const R = NEW_YEAR_PLAZA.radius;
const S = NEW_YEAR_VILLAGE_PART_SCALE;
const RINGS = NEW_YEAR_VILLAGE_RINGS;
const OFFSETS = NEW_YEAR_VILLAGE_RING_OFFSETS;

function withoutIndices(ring: readonly RingPlacement[], gap: readonly number[]): readonly RingPlacement[] {
  return Object.freeze(ring.filter((_, i) => !gap.includes(i)));
}

/**
 * The ring village. Villagers stand on the ring-path centre, lamps just outside the plaza, houses and pines further out; houses and
 * villagers face the sculpture, pines and lamps face outward (ringVillage.ts). No snowman and no gift pile.
 */
export const NEW_YEAR_VILLAGE: RingVillageDefinition = Object.freeze({
  houses: withoutIndices(
    evenRingPlacements(RINGS.houses.count, RINGS.houses.startDeg, R + OFFSETS.houses, S),
    NEW_YEAR_VILLAGE_SKY_GAP.houses,
  ),
  houseWindows: VILLAGE_HOUSE_WINDOWS,
  pines: withoutIndices(
    evenRingPlacements(RINGS.pines.count, RINGS.pines.startDeg, R + OFFSETS.pines, S),
    NEW_YEAR_VILLAGE_SKY_GAP.pines,
  ),
  pineClumps: Object.freeze([Object.freeze({ y: 0.45, radius: 0.3 }), Object.freeze({ y: 0.7, radius: 0.22 })]),
  // The pine's top clump; New Year has no snow, so it is drawn in the foliage material together with the other clumps
  // (newYearVillageLayout.ts). DRAFT, the 16.19 values.
  pineSnowCap: Object.freeze({ y: 0.88, radius: 0.15 }),
  lamps: withoutIndices(evenRingPlacements(RINGS.lamps.count, RINGS.lamps.startDeg, R + OFFSETS.lamps, S), NEW_YEAR_VILLAGE_SIGN_GAP.lamps),
  villagers: Object.freeze(
    evenRingPlacements(RINGS.villagers.count, RINGS.villagers.startDeg, R - NEW_YEAR_PLAZA.ringPath.width / 2, S).map(
      (p, i): RingVillagerPlacement => Object.freeze({ ...p, hat: NEW_YEAR_VILLAGER_HAT_INDICES.includes(i) }),
    ),
  ),
  snowmen: Object.freeze([]),
});

/** Plain roof: the Loy teal roof (not the terracotta of the clay "2027"). DRAFT colour. */
export const NEW_YEAR_VILLAGE_ROOF_MATERIAL: MatteMaterialSpec = Object.freeze({
  color: LOOK_PALETTE.roofTeal,
  roughness: 1,
  metalness: 0,
  flatShading: false,
});

/** The owner house roof geometry in the plain roof material. */
export const NEW_YEAR_VILLAGE_ROOF_PART: ScenePartSpec = Object.freeze({
  geometry: VILLAGE_HOUSE_ROOF_GEOMETRY,
  material: NEW_YEAR_VILLAGE_ROOF_MATERIAL,
  yOffset: VILLAGE_HOUSE_ROOF_Y_OFFSET,
  yawOffsetRad: 0,
  castShadow: true,
  receiveShadow: false,
});
