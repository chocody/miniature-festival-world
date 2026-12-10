import type { InstancedPartMaterialKind } from "@/components/canvas3d/geometry";
import { CHRISTMAS_GIFT_PILE_RESERVATION, CHRISTMAS_TREE_LOOK } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import {
  CHRISTMAS_PINE_PARTS,
  CHRISTMAS_PROP_WORLD_SCALE,
  CHRISTMAS_SNOWY_ROOF_PART,
  CHRISTMAS_VILLAGE,
  CHRISTMAS_VILLAGE_TIERS,
} from "@/config/events/christmas.village.config";
import type { ChristmasPropId } from "@/config/christmasPropModels.config";
import { VILLAGE_LIGHTS, type LightPresetId } from "@/config/look.config";
import { FOLIAGE_TIERS, HOUSE_SHELL_TIERS, QUALITY_TIERS, type RenderTier } from "@/config/performance.config";
import type { ScenePartSpec } from "@/config/scene.config";
import {
  VILLAGE_HOUSE_BODY_PARTS,
  VILLAGE_HOUSE_WINDOW_PART,
  VILLAGE_LAMP_HEAD_PART,
  VILLAGE_LAMP_POST_PART,
  VILLAGER_PARTS,
} from "@/config/villageParts.config";
import { trunkBasePropAnchor } from "@/core/world/growingTreeLayout";
import type { InstanceTransform } from "@/core/world/riverEnvironment";
import { buildRingVillageLayout, ringVillagers } from "@/core/world/ringVillage";

/*
 * MFW-105 (winter village): what the winter village draws per tier and light preset. Every transform is a module-level constant
 * (derived at load, never persisted: invariants A, B), so the draw list references stay stable across renders.
 */

/** three.js `name`s of the village objects (stable test selectors). */
export const CHRISTMAS_VILLAGE_OBJECT_NAMES = Object.freeze({
  root: "christmas-village",
  houseShells: "christmas-village-house-shells",
  houseRoofs: "christmas-village-house-roofs",
  houseWindows: "christmas-village-house-windows",
  pineTrunks: "christmas-village-pine-trunks",
  pineClumps: "christmas-village-pine-clumps",
  pineSnowCaps: "christmas-village-pine-snow-caps",
  lampPosts: "christmas-village-lamp-posts",
  lampHeads: "christmas-village-lamp-heads",
  villagerBodies: "christmas-village-villager-bodies",
  villagerHeads: "christmas-village-villager-heads",
  villagerHats: "christmas-village-villager-hats",
  snowmen: "christmas-snowmen",
  giftPile: "christmas-gift-pile",
});

export const CHRISTMAS_VILLAGE_LAYOUT = buildRingVillageLayout(CHRISTMAS_VILLAGE, CHRISTMAS_TREE.groundY);

const GIFT_PILE_ANCHOR = trunkBasePropAnchor(CHRISTMAS_TREE, CHRISTMAS_TREE_LOOK.trunkRadius, CHRISTMAS_GIFT_PILE_RESERVATION);
const DEG_TO_RAD = Math.PI / 180;

/** The gift pile in the MFW-100 trunk-base reservation, scaled to fit it. */
export const CHRISTMAS_GIFT_PILE_TRANSFORM: InstanceTransform = Object.freeze({
  position: Object.freeze({ x: GIFT_PILE_ANCHOR.x, y: GIFT_PILE_ANCHOR.y, z: GIFT_PILE_ANCHOR.z }),
  yawRad: CHRISTMAS_GIFT_PILE_RESERVATION.angleDeg * DEG_TO_RAD,
  scale: CHRISTMAS_PROP_WORLD_SCALE.gift_pile_01,
});

/** Instances of each owner prop (model base = instance position; the renderer lifts the model by its half height). */
export const CHRISTMAS_PROP_TRANSFORMS: Readonly<Record<ChristmasPropId, readonly InstanceTransform[]>> = Object.freeze({
  snowman_01: CHRISTMAS_VILLAGE_LAYOUT.snowmen,
  gift_pile_01: Object.freeze([CHRISTMAS_GIFT_PILE_TRANSFORM]),
});

/** Villagers per tier, precomputed (stable references). */
const VILLAGERS_BY_TIER = Object.freeze(
  Object.fromEntries(
    QUALITY_TIERS.map((t) => [t, ringVillagers(CHRISTMAS_VILLAGE, CHRISTMAS_TREE.groundY, CHRISTMAS_VILLAGE_TIERS[t].villagerCount)]),
  ) as Record<RenderTier, ReturnType<typeof ringVillagers>>,
);

export interface ChristmasVillagePartDraw {
  readonly name: string;
  readonly part: ScenePartSpec;
  readonly transforms: readonly InstanceTransform[];
  readonly materialKind: InstancedPartMaterialKind;
  readonly emissiveIntensity?: number;
}

/**
 * The village draws of a tier and light preset, in order: house shells, roofs, windows, pine trunks, clumps, snow caps, lamp posts,
 * lamp heads, villager bodies, heads, hats (villagers omitted when the tier has none; hats when none wears one).
 */
export function christmasVillageParts(tier: RenderTier, preset: LightPresetId): readonly ChristmasVillagePartDraw[] {
  const n = CHRISTMAS_VILLAGE_OBJECT_NAMES;
  const layout = CHRISTMAS_VILLAGE_LAYOUT;
  const lights = VILLAGE_LIGHTS[preset];
  const pine = CHRISTMAS_PINE_PARTS[FOLIAGE_TIERS[tier].variant];
  const draws: ChristmasVillagePartDraw[] = [
    {
      name: n.houseShells,
      part: VILLAGE_HOUSE_BODY_PARTS[HOUSE_SHELL_TIERS[tier]],
      transforms: layout.houses,
      materialKind: CHRISTMAS_VILLAGE_TIERS[tier].vertexColorMaterial,
    },
    { name: n.houseRoofs, part: CHRISTMAS_SNOWY_ROOF_PART, transforms: layout.houses, materialKind: "standard" },
    {
      name: n.houseWindows,
      part: VILLAGE_HOUSE_WINDOW_PART,
      transforms: layout.houseWindows,
      materialKind: "standard",
      emissiveIntensity: lights.windowEmissiveIntensity,
    },
    { name: n.pineTrunks, part: pine.trunk, transforms: layout.pineTrunks, materialKind: "standard" },
    { name: n.pineClumps, part: pine.clump, transforms: layout.pineClumps, materialKind: "standard" },
    { name: n.pineSnowCaps, part: pine.snowCap, transforms: layout.pineSnowCaps, materialKind: "standard" },
    { name: n.lampPosts, part: VILLAGE_LAMP_POST_PART, transforms: layout.lamps, materialKind: "standard" },
    {
      name: n.lampHeads,
      part: VILLAGE_LAMP_HEAD_PART,
      transforms: layout.lamps,
      materialKind: "standard",
      emissiveIntensity: lights.lanternEmissiveIntensity,
    },
  ];
  const villagers = VILLAGERS_BY_TIER[tier];
  if (villagers.bodies.length > 0) {
    draws.push(
      { name: n.villagerBodies, part: VILLAGER_PARTS.body, transforms: villagers.bodies, materialKind: "standard" },
      { name: n.villagerHeads, part: VILLAGER_PARTS.head, transforms: villagers.bodies, materialKind: "standard" },
    );
    if (villagers.hats.length > 0) {
      draws.push({ name: n.villagerHats, part: VILLAGER_PARTS.hat, transforms: villagers.hats, materialKind: "standard" });
    }
  }
  return Object.freeze(draws);
}
