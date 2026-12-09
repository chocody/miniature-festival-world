import type { RefObject } from "react";
import type { InstancedMesh } from "three";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { CHRISTMAS_PINE_PARTS, CHRISTMAS_SNOWY_ROOF_PART, CHRISTMAS_VILLAGE } from "@/config/events/christmas.village.config";
import { CHIMNEY_SMOKE_LOOK, HOUSE_CHIMNEY_TOP_LOCAL } from "@/config/gimmicks.config";
import { FALLING_LEAF_SLOTS } from "@/config/performance.config";
import { VILLAGE_HOUSE_BODY_PART, VILLAGE_HOUSE_WINDOWS, VILLAGE_LAMP_HEAD_PART } from "@/config/villageParts.config";
import type { WorldVec3 } from "@/core/coordinates";
import type { FoliageInstance, FoliageOwnerRef } from "@/core/world/foliageSwayShear";
import { buildHouseSmokeOrigins, buildLeafAnchor, type TreeLeafAnchor } from "@/components/canvas3d/effects/effectAnchors";
import { foliageBody, partTopY, propTapTarget, type PropTapTarget } from "@/components/canvas3d/effects/propTapTargets";
import { CHRISTMAS_VILLAGE_LAYOUT } from "./christmasVillageLayout";

/*
 * MFW-114: the tap anchors of the Christmas plaza — houses, pines and lamps — for the existing pooled reactions
 * (SCENE_TAP_REACTIONS). Module-level frozen constants derived once from the village layout and existing geometry constants; render-time
 * only, never persisted or sent (invariant A). No React, no three values.
 */

const layout = CHRISTMAS_VILLAGE_LAYOUT;
/** Clumps per pine (the layout emits them pine by pine). */
const CLUMPS_PER_PINE = CHRISTMAS_VILLAGE.pineClumps.length;
const clumpGeometry = CHRISTMAS_PINE_PARTS.FULL.clump.geometry;
const LUMP_AMPLITUDE = "lumpAmplitude" in clumpGeometry ? clumpGeometry.lumpAmplitude : 0;

function pineFoliage(t: (typeof layout.pineClumps)[number], pine: number): FoliageInstance {
  return Object.freeze({
    position: t.position,
    yawRad: t.yawRad,
    scale: t.scale,
    swayPivotY: layout.pineTrunks[pine].position.y,
    swayPhaseRad: 0,
  });
}

const clumps = Object.freeze(layout.pineClumps.map((t, k) => pineFoliage(t, Math.floor(k / CLUMPS_PER_PINE))));
const clumpOwners = Object.freeze(
  layout.pineClumps.map((_, k): FoliageOwnerRef => Object.freeze({ kind: "tree", index: Math.floor(k / CLUMPS_PER_PINE) })),
);
const snowCaps = Object.freeze(layout.pineSnowCaps.map((t, i) => pineFoliage(t, i)));
const snowCapOwners = Object.freeze(layout.pineSnowCaps.map((_, i): FoliageOwnerRef => Object.freeze({ kind: "tree", index: i })));

/** The pine clumps and snow caps as foliage instances with their owner pine (swayPivotY = the pine base; phase 0: sway is off). */
export const CHRISTMAS_PINE_FOLIAGE: Readonly<{
  clumps: readonly FoliageInstance[];
  clumpOwners: readonly FoliageOwnerRef[];
  snowCaps: readonly FoliageInstance[];
  snowCapOwners: readonly FoliageOwnerRef[];
}> = Object.freeze({ clumps, clumpOwners, snowCaps, snowCapOwners });

function houseTargets(): PropTapTarget[] {
  const body = VILLAGE_HOUSE_BODY_PART.geometry;
  const halfWidth = body.width / 2;
  const halfDepth = body.depth / 2;
  const roofTop = partTopY(CHRISTMAS_SNOWY_ROOF_PART);
  return layout.houses.map((h, i) => {
    const s = h.scale;
    return propTapTarget(
      "house",
      i,
      { x: h.position.x, y: h.position.y + (roofTop / 2) * s, z: h.position.z },
      Math.max(halfWidth, halfDepth, roofTop / 2) * s,
    );
  });
}

function pineTargets(): PropTapTarget[] {
  const all = [...clumps, ...snowCaps];
  const owners = [...clumpOwners, ...snowCapOwners];
  const out: PropTapTarget[] = [];
  layout.pineTrunks.forEach((t, i) => {
    const b = foliageBody(all, owners, "tree", i, LUMP_AMPLITUDE, t.position);
    if (b) out.push(propTapTarget("tree", i, b.center, b.radius));
  });
  return out;
}

/** The sphere form of Loy's lamp tap proxy: from the lamp base to the top of its head. */
function lampTargets(): PropTapTarget[] {
  const headRadius = VILLAGE_LAMP_HEAD_PART.geometry.radius;
  return layout.lamps.map((l, i) => {
    const halfHeight = ((VILLAGE_LAMP_HEAD_PART.yOffset + headRadius) * l.scale) / 2;
    return propTapTarget("lamp", i, { x: l.position.x, y: l.position.y + halfHeight, z: l.position.z }, halfHeight);
  });
}

/** Tap targets of the plaza, in order: houses, pines (kind "tree"), lamps. */
export const CHRISTMAS_VILLAGE_TAP_TARGETS: readonly PropTapTarget[] = Object.freeze([...houseTargets(), ...pineTargets(), ...lampTargets()]);

/** One chimney-smoke origin per house: the same owner house model (and chimney top) as Loy. */
export const CHRISTMAS_HOUSE_SMOKE_ORIGINS: readonly WorldVec3[] = buildHouseSmokeOrigins(
  layout.houses,
  HOUSE_CHIMNEY_TOP_LOCAL,
  CHIMNEY_SMOKE_LOOK.originLiftY,
);

/** The falling-leaf paths of every pine (crown = its clumps); the leaves land on the flat snow ground. */
export const CHRISTMAS_PINE_LEAF_ANCHORS: readonly TreeLeafAnchor[] = Object.freeze(
  layout.pineTrunks.map((_, i) =>
    buildLeafAnchor(i, foliageBody(clumps, clumpOwners, "tree", i, LUMP_AMPLITUDE, null), FALLING_LEAF_SLOTS, () => CHRISTMAS_TREE.groundY),
  ),
);

/** Window glasses per house (the owner house model). */
export const CHRISTMAS_WINDOWS_PER_HOUSE = VILLAGE_HOUSE_WINDOWS.length;

/** The pine meshes the tap shake writes (ChristmasVillage fills them). */
export interface ChristmasPineMeshRefs {
  readonly clumps: RefObject<InstancedMesh | null>;
  readonly snowCaps: RefObject<InstancedMesh | null>;
}
