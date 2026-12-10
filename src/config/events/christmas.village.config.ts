import { ORNAMENT_TIERS, type OrnamentBodyMaterial } from "@/config/events/christmas.ornaments.config";
import type { ChristmasPropId, ChristmasPropLod } from "@/config/christmasPropModels.config";
import type { FoliageVariant, RenderTier } from "@/config/performance.config";
import type { ScenePartSpec } from "@/config/scene.config";
import {
  VILLAGE_FOLIAGE_PARTS,
  VILLAGE_HOUSE_ROOF_GEOMETRY,
  VILLAGE_HOUSE_ROOF_Y_OFFSET,
  VILLAGE_HOUSE_WINDOWS,
} from "@/config/villageParts.config";
import type { RingPlacement, RingVillageDefinition, RingVillagerPlacement } from "@/core/world/ringVillage";
import { CHRISTMAS_SNOW_MATERIAL } from "./christmas.look.config";
import { CHRISTMAS_GIFT_PILE_RESERVATION, CHRISTMAS_TREE_LOOK } from "./christmas.scene.config";

/*
 * MFW-105 (backlog 16.19): the winter village around the plaza — the reused Loy village parts snowed in, on rings around the tree,
 * plus the owner's snowman (row 52: 2 anchors) and gift pile (the MFW-100 trunk-base reservation). Three-free and frozen.
 * Every number is DRAFT (owner art review from the PR screenshots) unless marked technical.
 */

/** `count` placements, evenly spaced (step 360 / count) from `startDeg`, all at `radius` and `scale`. */
function ringOf(count: number, startDeg: number, radius: number, scale: number): readonly RingPlacement[] {
  const step = 360 / count;
  return Object.freeze(Array.from({ length: count }, (_, k) => Object.freeze({ angleDeg: startDeg + step * k, radius, scale })));
}

/** Villagers that wear a hat (indices into the villager ring). DRAFT. */
const VILLAGER_HAT_INDICES: ReadonlySet<number> = new Set([1, 3, 5]);

/** Instance scale of the reused village parts (houses, pines, lamps, villagers). DRAFT. */
const VILLAGE_PART_SCALE = 1.3;

/**
 * Model extents of the owner's props (technical: the GLB maximum over both LODs, rounded up to 3 decimals; model-local, bbox centre
 * at the origin): halfHeight = max |y|, horizontalRadius = max hypot(x, z). Pinned by tests/unit/christmas-village-props.test.ts.
 */
export const CHRISTMAS_PROP_MODEL_EXTENTS: Readonly<Record<ChristmasPropId, Readonly<{ halfHeight: number; horizontalRadius: number }>>> =
  Object.freeze({
    snowman_01: Object.freeze({ halfHeight: 0.943, horizontalRadius: 0.588 }),
    gift_pile_01: Object.freeze({ halfHeight: 0.526, horizontalRadius: 0.939 }),
  });

/** World height of a snowman. DRAFT. */
export const CHRISTMAS_SNOWMAN_WORLD_HEIGHT = 0.8;

/**
 * World scale of each prop: the snowman CHRISTMAS_SNOWMAN_WORLD_HEIGHT tall; the gift pile as large as fits the reserved footprint
 * radius and height (CHRISTMAS_GIFT_PILE_RESERVATION, MFW-100).
 */
export const CHRISTMAS_PROP_WORLD_SCALE: Readonly<Record<ChristmasPropId, number>> = Object.freeze({
  snowman_01: CHRISTMAS_SNOWMAN_WORLD_HEIGHT / (2 * CHRISTMAS_PROP_MODEL_EXTENTS.snowman_01.halfHeight),
  gift_pile_01: Math.min(
    CHRISTMAS_GIFT_PILE_RESERVATION.footprintRadius / CHRISTMAS_PROP_MODEL_EXTENTS.gift_pile_01.horizontalRadius,
    CHRISTMAS_GIFT_PILE_RESERVATION.height / (2 * CHRISTMAS_PROP_MODEL_EXTENTS.gift_pile_01.halfHeight),
  ),
});

/** The 16.19 inner rings: the first N houses and pines of CHRISTMAS_VILLAGE (New Year reuses these, MFW-136). Technical. */
export const CHRISTMAS_INNER_RING_COUNTS = Object.freeze({ houses: 8, pines: 8 });

/**
 * MFW-158 (backlog 16.42, owner feedback 2026-12-10): two more rings of houses, each followed by a ring of pines, between the
 * 16.19 village and the edge of the snow ground, offset half a step so houses look through the gaps of the ring in front.
 * Spacing keeps every footprint apart (christmasVillageLayout.test.ts VL2). DRAFT (owner art review from the screenshots).
 */
const CHRISTMAS_OUTER_HOUSES: readonly RingPlacement[] = Object.freeze([
  ...ringOf(12, 15, 6.6, VILLAGE_PART_SCALE),
  ...ringOf(16, 11.25, 9.4, VILLAGE_PART_SCALE),
]);
const CHRISTMAS_OUTER_PINES: readonly RingPlacement[] = Object.freeze([
  ...ringOf(16, 0, 7.9, VILLAGE_PART_SCALE),
  ...ringOf(20, 4.5, 10.8, VILLAGE_PART_SCALE),
]);

/**
 * The ring village. The plaza (CHRISTMAS_PLAZA) ends at radius 3.1 and its ring path spans [2.6, 3.1]: villagers stand on the path
 * centre, lamps just outside it, houses and pines further out. Houses and villagers face the tree; pines, lamps and snowmen face
 * outward (ringVillage.ts). DRAFT.
 */
export const CHRISTMAS_VILLAGE: RingVillageDefinition = Object.freeze({
  // The 16.19 inner rings first (New Year mirrors them, MFW-136), then the MFW-158 outer rings (owner 2026-12-10: "หมู่บ้านก็น้อย").
  houses: Object.freeze([...ringOf(8, 22.5, 4.5, VILLAGE_PART_SCALE), ...CHRISTMAS_OUTER_HOUSES]),
  houseWindows: VILLAGE_HOUSE_WINDOWS,
  pines: Object.freeze([...ringOf(8, 0, 5.0, VILLAGE_PART_SCALE), ...CHRISTMAS_OUTER_PINES]),
  pineClumps: Object.freeze([Object.freeze({ y: 0.45, radius: 0.3 }), Object.freeze({ y: 0.7, radius: 0.22 })]),
  pineSnowCap: Object.freeze({ y: 0.88, radius: 0.15 }),
  lamps: ringOf(8, 0, 3.35, VILLAGE_PART_SCALE),
  villagers: Object.freeze(
    ringOf(6, 10, 2.85, VILLAGE_PART_SCALE).map(
      (p, i): RingVillagerPlacement => Object.freeze({ ...p, hat: VILLAGER_HAT_INDICES.has(i) }),
    ),
  ),
  // Row 52: two snowmen. DRAFT anchors.
  snowmen: Object.freeze([
    Object.freeze({ angleDeg: 35, radius: 3.6, scale: CHRISTMAS_PROP_WORLD_SCALE.snowman_01 }),
    Object.freeze({ angleDeg: 215, radius: 3.6, scale: CHRISTMAS_PROP_WORLD_SCALE.snowman_01 }),
  ]),
});

export interface ChristmasVillageTier {
  /** Villagers drawn: the first N of CHRISTMAS_VILLAGE.villagers (DRAFT). */
  readonly villagerCount: number;
  /** LOD of the owner's props (16.38 DRAFT: medium on HIGH / MEDIUM, low on LOW). */
  readonly propLod: ChristmasPropLod;
  /** Program of the vertex-coloured meshes (house shell, props): technical, the tier's ornament body program (ORNAMENT_TIERS). */
  readonly vertexColorMaterial: OrnamentBodyMaterial;
}

export const CHRISTMAS_VILLAGE_TIERS: Readonly<Record<RenderTier, Readonly<ChristmasVillageTier>>> = Object.freeze({
  HIGH: Object.freeze({ villagerCount: 6, propLod: "medium", vertexColorMaterial: ORNAMENT_TIERS.HIGH.bodyMaterial }),
  MEDIUM: Object.freeze({ villagerCount: 4, propLod: "medium", vertexColorMaterial: ORNAMENT_TIERS.MEDIUM.bodyMaterial }),
  LOW: Object.freeze({ villagerCount: 0, propLod: "low", vertexColorMaterial: ORNAMENT_TIERS.LOW.bodyMaterial }),
});

/** The owner house roof, snowed in: the same geometry in the snow material (no new colour). */
export const CHRISTMAS_SNOWY_ROOF_PART: ScenePartSpec = Object.freeze({
  geometry: VILLAGE_HOUSE_ROOF_GEOMETRY,
  material: CHRISTMAS_SNOW_MATERIAL,
  yOffset: VILLAGE_HOUSE_ROOF_Y_OFFSET,
  yawOffsetRad: 0,
  castShadow: true,
  receiveShadow: false,
});

export interface ChristmasPineParts {
  readonly trunk: ScenePartSpec;
  /** The reused leaf clump in the tree's foliage material. */
  readonly clump: ScenePartSpec;
  /** The same clump in snow, on top. */
  readonly snowCap: ScenePartSpec;
}

function pineParts(variant: FoliageVariant): Readonly<ChristmasPineParts> {
  const { treeTrunk, leafClump } = VILLAGE_FOLIAGE_PARTS[variant];
  return Object.freeze({
    trunk: treeTrunk,
    clump: Object.freeze({ ...leafClump, material: CHRISTMAS_TREE_LOOK.foliage }),
    snowCap: Object.freeze({ ...leafClump, material: CHRISTMAS_SNOW_MATERIAL }),
  });
}

/** Snowy pine clumps per foliage variant (FOLIAGE_TIERS); the material objects are shared across variants. */
export const CHRISTMAS_PINE_PARTS: Readonly<Record<FoliageVariant, Readonly<ChristmasPineParts>>> = Object.freeze({
  FULL: pineParts("FULL"),
  LIGHT: pineParts("LIGHT"),
});
