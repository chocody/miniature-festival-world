import { worldToPlanarCoord, type PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import type { WorldVec3 } from "@/core/coordinates/types";
import { parsePersistableCoord } from "@/core/coordinates/validateCoord";
import type { SkyRigView } from "@/core/camera/skyRig";
import { bandFocusDepth, treeTopY, type TreeBandMetrics } from "@/core/camera/treeRig";
import type { InteractionMode } from "@/core/interaction";
import { isSkySlot, type RitualState } from "@/core/ritual/ritualStateMachine";
import type { PublicCreation } from "@/services/api/creationTypes";
import { nearestFreeSkySlot, skySlotKey, skySlots, skyZoneRect, type ConstellationSkyConfig } from "./constellationSky";

/*
 * MFW-141 (story 17.16, plan L17 §B.1): send mode on the New Year sky — the open zone, the camera hold on it, the ghost slot (the
 * free slot nearest the view centre, or the tapped one) and the slot the send ghost mesh shows per ritual phase. Pure and three-free;
 * not exported from the `@/core/world` barrel. A ghost is parametric only (zone + PlanarZoneCoord, invariant A); the one world point
 * here (a tap hit) is an input that never leaves the 3D layer.
 */

type Streamed = Readonly<Record<number, readonly PublicCreation[]>>;
type Occ = readonly PlanarZoneCoord[];

/** The zone a star is sent into: the newest zone with a free slot, or a virtual N + 1 (display only, never stored). */
export interface OpenSkyZone {
  readonly zone: number;
  readonly virtual: boolean;
}

/** The slot the star will take (parametric only, invariant A). */
export interface SkyGhost {
  readonly zone: number;
  readonly slot: PlanarZoneCoord;
}

const NO_COORDS: Occ = Object.freeze([]);

/** The valid PLANAR_ZONE coords of the items of `zone`; `undefined` → []. Frozen. */
export function occupiedSkyCoords(zone: number, items: readonly PublicCreation[] | undefined): Occ {
  if (!items || items.length === 0) return NO_COORDS;
  const out: PlanarZoneCoord[] = [];
  for (const item of items) {
    if (item.zoneId !== zone) continue;
    const parsed = parsePersistableCoord(item.coord);
    if (parsed.ok && parsed.coord.mode === "PLANAR_ZONE") out.push(parsed.coord);
  }
  return Object.freeze(out);
}

/**
 * The open zone of a sky of `zoneCount` zones: zone N when it has a free slot, else a virtual N + 1 (while N < maxZones). Null when
 * the count is unknown or out of range, or zone N is not streamed yet.
 */
export function openSkyZone(sky: ConstellationSkyConfig, zoneCount: number | null, streamed: Streamed): OpenSkyZone | null {
  if (zoneCount === null || !Number.isInteger(zoneCount) || zoneCount < 1 || zoneCount > sky.maxZones) return null;
  const items = streamed[zoneCount];
  if (items === undefined) return null;
  const free = nearestFreeSkySlot(sky, skySlots(sky)[0], occupiedSkyCoords(zoneCount, items));
  if (free !== null) return Object.freeze({ zone: zoneCount, virtual: false });
  if (zoneCount < sky.maxZones) return Object.freeze({ zone: zoneCount + 1, virtual: true });
  return null;
}

/** The camera hold: the base view, or the open zone (a virtual N + 1 also grows the displayed sky by one). Frozen. */
export function sendView(base: SkyRigView, open: OpenSkyZone | null): SkyRigView {
  if (open === null) return base;
  if (open.virtual) return Object.freeze({ zoneCount: open.zone, zone: open.zone });
  return Object.freeze({ zoneCount: base.zoneCount, zone: open.zone });
}

/**
 * The coord at the held view centre of `zone` in an `n`-zone sky: u from the pan x, v from the zone's focus height. Not clamped.
 * Throws RangeError for a zone not in the sky (skyZoneRect).
 */
export function skyViewCentreCoord(
  sky: ConstellationSkyConfig,
  m: TreeBandMetrics,
  n: number,
  zone: number,
  panX: number,
): PlanarZoneCoord {
  const rect = skyZoneRect(sky, zone, n);
  return {
    mode: "PLANAR_ZONE",
    u: (panX - rect.origin.x) / sky.zoneWidth,
    v: (treeTopY(m, n) - bandFocusDepth(m, n, zone) - rect.origin.y) / sky.zoneHeight,
  };
}

/** The free slot of the open zone nearest the view centre; null when the zone is full. */
export function skyCentreGhost(
  sky: ConstellationSkyConfig,
  m: TreeBandMetrics,
  open: OpenSkyZone,
  n: number,
  panX: number,
  occ: Occ,
): SkyGhost | null {
  const slot = nearestFreeSkySlot(sky, skyViewCentreCoord(sky, m, n, open.zone, panX), occ);
  return slot === null ? null : Object.freeze({ zone: open.zone, slot });
}

/** A tap's sky-plane hit → the nearest free slot of the open zone; null off the zone (past `tolerance`) or when it is full. */
export function skyTapGhost(
  sky: ConstellationSkyConfig,
  hit: WorldVec3,
  open: OpenSkyZone,
  n: number,
  occ: Occ,
  tolerance: number,
): SkyGhost | null {
  const coord = worldToPlanarCoord(hit, skyZoneRect(sky, open.zone, n), tolerance);
  if (coord === null) return null;
  const slot = nearestFreeSkySlot(sky, coord, occ);
  return slot === null ? null : Object.freeze({ zone: open.zone, slot });
}

/** The slot the send ghost mesh shows: the ghost in IDLE, the landing slot while RELEASING; otherwise none. */
export function sendMeshGhost(
  mode: InteractionMode | null,
  ritual: RitualState,
  ghost: SkyGhost | null,
  openZone: number | null,
): SkyGhost | null {
  if (mode !== "RITUAL_RELEASE") return null;
  if (ritual.phase === "IDLE") return ghost;
  if (ritual.phase === "RELEASING" && ritual.landing !== null && isSkySlot(ritual.landing) && openZone !== null) {
    return { zone: openZone, slot: ritual.landing };
  }
  return null;
}

/** Identity key of a ghost: `${zone}|${skySlotKey(slot)}`. */
export function skyGhostKey(g: SkyGhost): string {
  return `${g.zone}|${skySlotKey(g.slot)}`;
}
