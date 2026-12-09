import { NEW_YEAR_LIGHT_PRESET, NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import {
  NEW_YEAR_VILLAGE,
  NEW_YEAR_VILLAGE_ROOF_PART,
} from "@/config/events/newYear.village.config";
import { VILLAGE_LIGHTS } from "@/config/look.config";
import {
  FOLIAGE_TIERS,
  HOUSE_SHELL_TIERS,
  NEW_YEAR_VILLAGE_TIERS,
  QUALITY_TIERS,
  type RenderTier,
} from "@/config/performance.config";
import type { ScenePartSpec } from "@/config/scene.config";
import {
  VILLAGE_FOLIAGE_PARTS,
  VILLAGE_HOUSE_BODY_PARTS,
  VILLAGE_HOUSE_WINDOW_PART,
  VILLAGE_LAMP_HEAD_PART,
  VILLAGE_LAMP_POST_PART,
  VILLAGER_PARTS,
} from "@/config/villageParts.config";
import type { InstanceTransform } from "@/core/world/riverEnvironment";
import { buildRingVillageLayout, ringVillagers } from "@/core/world/ringVillage";

/*
 * MFW-136 (story 17-11): what the New Year village draws per tier. Every transform is a module-level constant (derived at load, never
 * persisted: invariants A, B); the draw list of a tier is precomputed, so it never depends on the zone count and a call allocates
 * nothing. New Year is night only (N6): the light levels come from the constant NEW_YEAR_LIGHT_PRESET, never from the store.
 */

/** three.js `name`s of the village objects (stable test selectors). */
export const NEW_YEAR_VILLAGE_OBJECT_NAMES = Object.freeze({
  root: "new-year-village",
  houseShells: "new-year-village-house-shells",
  houseRoofs: "new-year-village-house-roofs",
  houseWindows: "new-year-village-house-windows",
  pineTrunks: "new-year-village-pine-trunks",
  pineClumps: "new-year-village-pine-clumps",
  lampPosts: "new-year-village-lamp-posts",
  lampHeads: "new-year-village-lamp-heads",
  villagerBodies: "new-year-village-villager-bodies",
  villagerHeads: "new-year-village-villager-heads",
  villagerHats: "new-year-village-villager-hats",
});

export const NEW_YEAR_VILLAGE_LAYOUT = buildRingVillageLayout(NEW_YEAR_VILLAGE, NEW_YEAR_PLAZA.groundY);

/** Every pine clump: the lower clumps and the top one (there is no snow, so the top clump is green too). */
export const NEW_YEAR_PINE_CLUMP_TRANSFORMS: readonly InstanceTransform[] = Object.freeze([
  ...NEW_YEAR_VILLAGE_LAYOUT.pineClumps,
  ...NEW_YEAR_VILLAGE_LAYOUT.pineSnowCaps,
]);

export interface NewYearVillagePartDraw {
  readonly name: string;
  readonly part: ScenePartSpec;
  readonly transforms: readonly InstanceTransform[];
  readonly emissiveIntensity?: number;
}

function buildParts(tier: RenderTier): readonly NewYearVillagePartDraw[] {
  const n = NEW_YEAR_VILLAGE_OBJECT_NAMES;
  const layout = NEW_YEAR_VILLAGE_LAYOUT;
  const lights = VILLAGE_LIGHTS[NEW_YEAR_LIGHT_PRESET];
  const foliage = VILLAGE_FOLIAGE_PARTS[FOLIAGE_TIERS[tier].variant];
  const draws: NewYearVillagePartDraw[] = [
    { name: n.houseShells, part: VILLAGE_HOUSE_BODY_PARTS[HOUSE_SHELL_TIERS[tier]], transforms: layout.houses },
    { name: n.houseRoofs, part: NEW_YEAR_VILLAGE_ROOF_PART, transforms: layout.houses },
    {
      name: n.houseWindows,
      part: VILLAGE_HOUSE_WINDOW_PART,
      transforms: layout.houseWindows,
      emissiveIntensity: lights.windowEmissiveIntensity,
    },
    { name: n.pineTrunks, part: foliage.treeTrunk, transforms: layout.pineTrunks },
    { name: n.pineClumps, part: foliage.leafClump, transforms: NEW_YEAR_PINE_CLUMP_TRANSFORMS },
    { name: n.lampPosts, part: VILLAGE_LAMP_POST_PART, transforms: layout.lamps },
    {
      name: n.lampHeads,
      part: VILLAGE_LAMP_HEAD_PART,
      transforms: layout.lamps,
      emissiveIntensity: lights.lanternEmissiveIntensity,
    },
  ];
  const villagers = ringVillagers(NEW_YEAR_VILLAGE, NEW_YEAR_PLAZA.groundY, NEW_YEAR_VILLAGE_TIERS[tier].villagerCount);
  if (villagers.bodies.length > 0) {
    draws.push(
      { name: n.villagerBodies, part: VILLAGER_PARTS.body, transforms: villagers.bodies },
      { name: n.villagerHeads, part: VILLAGER_PARTS.head, transforms: villagers.bodies },
    );
    if (villagers.hats.length > 0) draws.push({ name: n.villagerHats, part: VILLAGER_PARTS.hat, transforms: villagers.hats });
  }
  return Object.freeze(draws.map((d) => Object.freeze(d)));
}

const PARTS_BY_TIER: Readonly<Record<RenderTier, readonly NewYearVillagePartDraw[]>> = Object.freeze(
  Object.fromEntries(QUALITY_TIERS.map((t) => [t, buildParts(t)])) as Record<RenderTier, readonly NewYearVillagePartDraw[]>,
);

/**
 * The village draws of a tier, in order: house shells, roofs, windows, pine trunks, clumps, lamp posts, lamp heads, villager bodies,
 * heads, hats (villagers omitted when the tier has none; hats when none wears one). Frozen, precomputed: the same reference per call.
 */
export function newYearVillageParts(tier: RenderTier): readonly NewYearVillagePartDraw[] {
  return PARTS_BY_TIER[tier];
}
