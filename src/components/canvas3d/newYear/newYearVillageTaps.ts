import type { RefObject } from "react";
import type { InstancedMesh } from "three";
import { NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { NEW_YEAR_VILLAGE, NEW_YEAR_VILLAGE_ROOF_PART } from "@/config/events/newYear.village.config";
import { CHIMNEY_SMOKE_LOOK, HOUSE_CHIMNEY_TOP_LOCAL } from "@/config/gimmicks.config";
import { FALLING_LEAF_SLOTS } from "@/config/performance.config";
import {
  VILLAGE_FOLIAGE_PARTS,
  VILLAGE_HOUSE_BODY_PART,
  VILLAGE_HOUSE_WINDOWS,
  VILLAGE_LAMP_HEAD_PART,
} from "@/config/villageParts.config";
import type { WorldVec3 } from "@/core/coordinates";
import type { FoliageInstance, FoliageOwnerRef } from "@/core/world/foliageSwayShear";
import { buildHouseSmokeOrigins, buildLeafAnchor, type TreeLeafAnchor } from "../effects/effectAnchors";
import { foliageBody, partTopY, propTapTarget, type PropTapTarget } from "../effects/propTapTargets";
import { NEW_YEAR_PINE_CLUMP_TRANSFORMS, NEW_YEAR_VILLAGE_LAYOUT } from "./newYearVillageLayout";

/*
 * MFW-166 (story 17-31; owner 2026-12-11: "กดอะไรก็ไม่ได้"): the tap anchors of the New Year village — houses, pines and lamps —
 * for the pooled reactions the Christmas village uses (MFW-114, SCENE_TAP_REACTIONS). Module-level frozen constants derived once
 * from the village layout and the shared part geometry; render-time only, never persisted or sent (invariant A). No React, no three
 * values.
 */

const layout = NEW_YEAR_VILLAGE_LAYOUT;
/** Lower clumps per pine (the layout emits them pine by pine); the top clump (the "snow cap" slot, green here) follows them all. */
const LOWER_CLUMPS_PER_PINE = NEW_YEAR_VILLAGE.pineClumps.length;
const clumpGeometry = VILLAGE_FOLIAGE_PARTS.FULL.leafClump.geometry;
const LUMP_AMPLITUDE = "lumpAmplitude" in clumpGeometry ? clumpGeometry.lumpAmplitude : 0;
const LOWER_CLUMP_COUNT = layout.pineClumps.length;

/** Owner pine of clump k of NEW_YEAR_PINE_CLUMP_TRANSFORMS (lower clumps first, then one top clump per pine). */
function pineOfClump(k: number): number {
  return k < LOWER_CLUMP_COUNT ? Math.floor(k / LOWER_CLUMPS_PER_PINE) : k - LOWER_CLUMP_COUNT;
}

const clumps = Object.freeze(
  NEW_YEAR_PINE_CLUMP_TRANSFORMS.map(
    (t, k): FoliageInstance =>
      Object.freeze({
        position: t.position,
        yawRad: t.yawRad,
        scale: t.scale,
        swayPivotY: layout.pineTrunks[pineOfClump(k)].position.y,
        swayPhaseRad: 0,
      }),
  ),
);
const clumpOwners = Object.freeze(
  NEW_YEAR_PINE_CLUMP_TRANSFORMS.map((_, k): FoliageOwnerRef => Object.freeze({ kind: "tree", index: pineOfClump(k) })),
);

/** Every pine clump (the one clump mesh) as a foliage instance with its owner pine (swayPivotY = the pine base; sway is off). */
export const NEW_YEAR_PINE_FOLIAGE: Readonly<{ clumps: readonly FoliageInstance[]; clumpOwners: readonly FoliageOwnerRef[] }> =
  Object.freeze({ clumps, clumpOwners });

function houseTargets(): PropTapTarget[] {
  const body = VILLAGE_HOUSE_BODY_PART.geometry;
  const halfWidth = body.width / 2;
  const halfDepth = body.depth / 2;
  const roofTop = partTopY(NEW_YEAR_VILLAGE_ROOF_PART);
  return layout.houses.map((h, i) =>
    propTapTarget(
      "house",
      i,
      { x: h.position.x, y: h.position.y + (roofTop / 2) * h.scale, z: h.position.z },
      Math.max(halfWidth, halfDepth, roofTop / 2) * h.scale,
    ),
  );
}

function pineTargets(): PropTapTarget[] {
  const out: PropTapTarget[] = [];
  layout.pineTrunks.forEach((t, i) => {
    const b = foliageBody(clumps, clumpOwners, "tree", i, LUMP_AMPLITUDE, t.position);
    if (b) out.push(propTapTarget("tree", i, b.center, b.radius));
  });
  return out;
}

/** From the lamp base to the top of its head (Loy's lamp proxy, sphere form). */
function lampTargets(): PropTapTarget[] {
  const headRadius = VILLAGE_LAMP_HEAD_PART.geometry.radius;
  return layout.lamps.map((l, i) => {
    const halfHeight = ((VILLAGE_LAMP_HEAD_PART.yOffset + headRadius) * l.scale) / 2;
    return propTapTarget("lamp", i, { x: l.position.x, y: l.position.y + halfHeight, z: l.position.z }, halfHeight);
  });
}

/** Tap targets of the village, in order: houses, pines (kind "tree"), lamps. */
export const NEW_YEAR_VILLAGE_TAP_TARGETS: readonly PropTapTarget[] = Object.freeze([
  ...houseTargets(),
  ...pineTargets(),
  ...lampTargets(),
]);

/** One chimney-smoke origin per house (the owner house model and its chimney top, as Loy and Christmas). */
export const NEW_YEAR_HOUSE_SMOKE_ORIGINS: readonly WorldVec3[] = buildHouseSmokeOrigins(
  layout.houses,
  HOUSE_CHIMNEY_TOP_LOCAL,
  CHIMNEY_SMOKE_LOOK.originLiftY,
);

/** The falling-leaf paths of every pine (crown = its clumps); the leaves land on the plaza ground. */
export const NEW_YEAR_PINE_LEAF_ANCHORS: readonly TreeLeafAnchor[] = Object.freeze(
  layout.pineTrunks.map((_, i) =>
    buildLeafAnchor(i, foliageBody(clumps, clumpOwners, "tree", i, LUMP_AMPLITUDE, null), FALLING_LEAF_SLOTS, () => NEW_YEAR_PLAZA.groundY),
  ),
);

/** Window glasses per house (the owner house model). */
export const NEW_YEAR_WINDOWS_PER_HOUSE = VILLAGE_HOUSE_WINDOWS.length;

/** The pine clump mesh the tap shake writes (NewYearVillage fills it). */
export type NewYearPineMeshRef = RefObject<InstancedMesh | null>;
