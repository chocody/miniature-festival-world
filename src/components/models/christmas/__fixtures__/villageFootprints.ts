import { CHRISTMAS_PROP_MODEL_EXTENTS, CHRISTMAS_VILLAGE } from "@/config/events/christmas.village.config";
import type { ChristmasPropId } from "@/config/christmasPropModels.config";
import {
  VILLAGE_HOUSE_BODY_PARTS,
  VILLAGE_HOUSE_ROOF_GEOMETRY,
  VILLAGE_HOUSE_ROOF_Y_OFFSET,
  VILLAGE_LAMP_HEAD_PART,
  VILLAGER_PARTS,
} from "@/config/villageParts.config";
import type { InstanceTransform } from "@/core/world/riverEnvironment";
import { CHRISTMAS_PROP_TRANSFORMS, CHRISTMAS_VILLAGE_LAYOUT } from "../christmasVillageLayout";

/*
 * MFW-105 test fixture: a vertical-cylinder footprint (centre x, z at the instance, radius r, height h above the base) per village
 * instance, from the part dimensions × the instance scale. Used by the layout and projection tests only.
 */

export type FootprintKind = "house" | "pine" | "lamp" | "villager" | ChristmasPropId;

export interface Footprint {
  readonly kind: FootprintKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly footprintRadius: number;
  readonly height: number;
}

const shell = VILLAGE_HOUSE_BODY_PARTS.FULL.geometry;
const roof = VILLAGE_HOUSE_ROOF_GEOMETRY;
if (shell.kind !== "staticMesh") throw new Error("the house shell is a static mesh");
const head = VILLAGE_LAMP_HEAD_PART.geometry;
const hat = VILLAGER_PARTS.hat.geometry;
const cap = CHRISTMAS_VILLAGE.pineSnowCap;

/** Local (scale 1) radius and height of each kind. */
export const LOCAL_FOOTPRINTS: Readonly<Record<FootprintKind, { readonly r: number; readonly h: number }>> = Object.freeze({
  house: {
    r: Math.hypot(Math.max(shell.width, roof.width) / 2, Math.max(shell.depth, roof.depth) / 2),
    h: VILLAGE_HOUSE_ROOF_Y_OFFSET + roof.height / 2,
  },
  pine: { r: Math.max(...CHRISTMAS_VILLAGE.pineClumps.map((c) => c.radius), cap.radius), h: cap.y + cap.radius },
  lamp: { r: head.radius, h: VILLAGE_LAMP_HEAD_PART.yOffset + head.radius },
  villager: { r: hat.radius, h: VILLAGER_PARTS.hat.yOffset + hat.height / 2 },
  snowman_01: { r: CHRISTMAS_PROP_MODEL_EXTENTS.snowman_01.horizontalRadius, h: 2 * CHRISTMAS_PROP_MODEL_EXTENTS.snowman_01.halfHeight },
  gift_pile_01: {
    r: CHRISTMAS_PROP_MODEL_EXTENTS.gift_pile_01.horizontalRadius,
    h: 2 * CHRISTMAS_PROP_MODEL_EXTENTS.gift_pile_01.halfHeight,
  },
});

export function footprintOf(kind: FootprintKind, t: InstanceTransform): Footprint {
  const local = LOCAL_FOOTPRINTS[kind];
  return {
    kind,
    x: t.position.x,
    y: t.position.y,
    z: t.position.z,
    footprintRadius: local.r * t.scale,
    height: local.h * t.scale,
  };
}

/** Every village footprint with the given villager bodies (e.g. the HIGH ones), the snowmen and the gift pile. */
export function villageFootprints(villagers: readonly InstanceTransform[]): readonly Footprint[] {
  const L = CHRISTMAS_VILLAGE_LAYOUT;
  return [
    ...L.houses.map((t) => footprintOf("house", t)),
    ...L.pineTrunks.map((t) => footprintOf("pine", t)),
    ...L.lamps.map((t) => footprintOf("lamp", t)),
    ...villagers.map((t) => footprintOf("villager", t)),
    ...CHRISTMAS_PROP_TRANSFORMS.snowman_01.map((t) => footprintOf("snowman_01", t)),
    ...CHRISTMAS_PROP_TRANSFORMS.gift_pile_01.map((t) => footprintOf("gift_pile_01", t)),
  ];
}
