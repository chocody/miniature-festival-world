import { ZONE_ID_MIN } from "@/config/world.config";
import {
  planarCoordToWorld,
  worldToPlanarCoord,
  PLANAR_HIT_TOLERANCE_DEFAULT,
  type PlanarZoneCoord,
  type PlanarZoneRect,
} from "@/core/coordinates/PlanarGridCoord";
import type { WorldVec3 } from "@/core/coordinates/types";

/*
 * The growing New Year constellation sky (MFW-129, story 17.4, plan L17 §B.1): a pure, deterministic, three-free model shared
 * by server and client. Zone n of N is one constellation row on a vertical plane; the newest zone (n = N) sits lowest and
 * older zones rise one rowPitch per newer zone. Every zone has the same frozen star slot table, stored only as
 * PlanarZoneCoord (invariant A); world positions are derived at render time (invariant B). Not exported from the
 * `@/core/world` barrel so the server can import it without the three-using siblings (guarded by
 * tests/unit/constellation-sky-boundary.test.ts).
 *
 * Every function allocates (or returns memoized frozen data); a per-frame caller (17.12+) must cache the results.
 */

export interface ConstellationSkyConfig {
  readonly slotTableVersion: string; // part of the fingerprint
  readonly slotUvDenominator: number; // power of two; u = slotTable[i][0] / d, v = slotTable[i][1] / d
  readonly slotTable: readonly (readonly [number, number])[]; // integer (uq, vq); order = slot index
  readonly zoneWidth: number; // world units, along +x (u)
  readonly zoneHeight: number; // world units, along +y (v)
  readonly rowPitch: number; // world Y between the bottoms of zone n+1 and zone n
  readonly baseY: number; // bottom edge of the newest zone
  readonly centerX: number; // zone rects are centred on this x
  readonly planeZ: number; // z of the sky plane
  readonly maxZones: number; // largest N
  readonly starClearance: number; // world units: a slot this near (or nearer) to a star of the zone is not free
}

/** Integer in [ZONE_ID_MIN, ZONE_ID_MIN + maxZones − 1]. Never throws. */
export function isSkyZoneId(sky: ConstellationSkyConfig, n: number): boolean {
  return Number.isInteger(n) && n >= ZONE_ID_MIN && n <= ZONE_ID_MIN + sky.maxZones - 1;
}

/**
 * World rectangle of zone n in a sky of N zones. The newest zone (n = N) has its bottom at baseY; each older zone sits one
 * rowPitch higher. Throws RangeError for an out-of-range N or n. Allocates.
 */
export function skyZoneRect(sky: ConstellationSkyConfig, n: number, zoneCount: number): PlanarZoneRect {
  if (!Number.isInteger(zoneCount) || zoneCount < 1 || zoneCount > sky.maxZones) {
    throw new RangeError(`zone count out of range: ${zoneCount}`);
  }
  if (!Number.isInteger(n) || n < ZONE_ID_MIN || n > ZONE_ID_MIN + zoneCount - 1) {
    throw new RangeError(`zone ${n} is not in a ${zoneCount}-zone sky`);
  }
  return {
    origin: {
      x: sky.centerX - sky.zoneWidth / 2,
      y: sky.baseY + (ZONE_ID_MIN + zoneCount - 1 - n) * sky.rowPitch,
      z: sky.planeZ,
    },
    uAxis: { x: sky.zoneWidth, y: 0, z: 0 },
    vAxis: { x: 0, y: sky.zoneHeight, z: 0 },
  };
}

const SLOT_CACHE = new WeakMap<ConstellationSkyConfig, readonly PlanarZoneCoord[]>();

/** Star slots of every zone, in table order (slot index = position). Frozen and memoized per config. */
export function skySlots(sky: ConstellationSkyConfig): readonly PlanarZoneCoord[] {
  const cached = SLOT_CACHE.get(sky);
  if (cached) return cached;
  const d = sky.slotUvDenominator;
  const slots = Object.freeze(
    sky.slotTable.map(([uq, vq]) => Object.freeze({ mode: "PLANAR_ZONE" as const, u: uq / d, v: vq / d })),
  );
  SLOT_CACHE.set(sky, slots);
  return slots;
}

/** Number of star slots of one zone (the same for every zone). */
export function skyZoneCapacity(sky: ConstellationSkyConfig): number {
  return skySlots(sky).length;
}

/** Identity key of a slot; compare slots by this key after snapToSkySlot, never by rounding. */
export function skySlotKey(coord: PlanarZoneCoord): string {
  return `${coord.u}|${coord.v}`;
}

/** Squared distance between two coords of one zone, in world units. */
function slotDistance2(sky: ConstellationSkyConfig, a: PlanarZoneCoord, b: PlanarZoneCoord): number {
  const du = (a.u - b.u) * sky.zoneWidth;
  const dv = (a.v - b.v) * sky.zoneHeight;
  return du * du + dv * dv;
}

/** Lowest-index slot with the strictly smallest squared distance in zone world units; null when no slot is accepted. */
function nearestSlot(
  sky: ConstellationSkyConfig,
  u: number,
  v: number,
  accept: (slot: PlanarZoneCoord) => boolean,
): PlanarZoneCoord | null {
  let best: PlanarZoneCoord | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const slot of skySlots(sky)) {
    if (!accept(slot)) continue;
    const du = (u - slot.u) * sky.zoneWidth;
    const dv = (v - slot.v) * sky.zoneHeight;
    const d = du * du + dv * dv;
    if (d < bestD) {
      bestD = d;
      best = slot;
    }
  }
  return best;
}

const inUnitRange = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Nearest slot (the frozen slot object); null when u or v is not finite or lies outside [0, 1]. */
export function snapToSkySlot(sky: ConstellationSkyConfig, coord: PlanarZoneCoord): PlanarZoneCoord | null {
  if (!inUnitRange(coord.u) || !inUnitRange(coord.v)) return null;
  return nearestSlot(sky, coord.u, coord.v, () => true);
}

/**
 * The keys of the taken slots of one zone: the slot each occupant snaps to, and every slot closer to it than `starClearance`. A star
 * stored on a slot of this table takes only its own slot (the table's spacing is wider); one stored with an older table (MFW-178)
 * lies between the slots and takes each one it would touch. Occupants outside [0, 1] are ignored.
 */
function takenSkySlots(sky: ConstellationSkyConfig, occupied: Iterable<PlanarZoneCoord>): ReadonlySet<string> {
  const taken = new Set<string>();
  const clearance2 = sky.starClearance * sky.starClearance;
  for (const o of occupied) {
    const own = snapToSkySlot(sky, o);
    if (own === null) continue;
    taken.add(skySlotKey(own));
    for (const slot of skySlots(sky)) {
      if (slotDistance2(sky, o, slot) < clearance2) taken.add(skySlotKey(slot));
    }
  }
  return taken;
}

/** The slots of one zone that no occupant takes, in table order. */
export function freeSkySlots(sky: ConstellationSkyConfig, occupied: Iterable<PlanarZoneCoord>): readonly PlanarZoneCoord[] {
  const taken = takenSkySlots(sky, occupied);
  return skySlots(sky).filter((s) => !taken.has(skySlotKey(s)));
}

/**
 * MFW-178: a free slot far from the zone's other stars, for a visitor who chose none. Of the free slots that `accept` allows, those
 * whose distance to the nearest occupant is at least `spread` times the best one qualify, and `roll` in [0, 1) picks one: two visitors
 * at the same time rarely get the same slot, and the zone fills evenly. The same input gives the same slot. Null when none qualifies.
 */
export function spreadFreeSkySlot(
  sky: ConstellationSkyConfig,
  occupied: readonly PlanarZoneCoord[],
  roll: number,
  spread: number,
  accept: (slot: PlanarZoneCoord) => boolean = () => true,
): PlanarZoneCoord | null {
  const free = freeSkySlots(sky, occupied).filter(accept);
  const room = free.map((s) => Math.sqrt(occupied.reduce((d, o) => Math.min(d, slotDistance2(sky, o, s)), Number.POSITIVE_INFINITY)));
  const least = Math.max(...room) * spread;
  const roomy = free.filter((_, i) => room[i] >= least);
  if (roomy.length === 0) return null;
  return roomy[Math.min(roomy.length - 1, Math.floor(clamp01(roll) * roomy.length))];
}

/**
 * Nearest free slot (freeSkySlots) of one zone to `candidate` (u and v clamped to [0, 1]; a ghost may be dragged past an edge). The
 * caller passes the occupants of that zone. Null when every slot is taken. Throws RangeError for a non-finite candidate u or v.
 */
export function nearestFreeSkySlot(
  sky: ConstellationSkyConfig,
  candidate: PlanarZoneCoord,
  occupied: Iterable<PlanarZoneCoord>,
): PlanarZoneCoord | null {
  if (!Number.isFinite(candidate.u) || !Number.isFinite(candidate.v)) {
    throw new RangeError("candidate u and v must be finite");
  }
  const taken = takenSkySlots(sky, occupied);
  return nearestSlot(sky, clamp01(candidate.u), clamp01(candidate.v), (s) => !taken.has(skySlotKey(s)));
}

/** World position of a sky coord in zone n of N (derived at render time, never persisted — invariants A, B). */
export function skyCoordToWorld(
  sky: ConstellationSkyConfig,
  coord: PlanarZoneCoord,
  n: number,
  zoneCount: number,
): WorldVec3 {
  return planarCoordToWorld(coord, skyZoneRect(sky, n, zoneCount));
}

/** Inverse of skyCoordToWorld for zone n of N; null off the plane or past an edge by more than `tolerance` (world units). */
export function skyWorldToCoord(
  sky: ConstellationSkyConfig,
  p: WorldVec3,
  n: number,
  zoneCount: number,
  tolerance: number = PLANAR_HIT_TOLERANCE_DEFAULT,
): PlanarZoneCoord | null {
  return worldToPlanarCoord(p, skyZoneRect(sky, n, zoneCount), tolerance);
}

/**
 * Canonical string of everything that defines stored coords (version, denominator, table). Geometry (width, height, pitch,
 * baseY, centerX, planeZ) and maxZones do not move a stored coord and are left out.
 */
export function skySlotTableFingerprint(sky: ConstellationSkyConfig): string {
  return `${sky.slotTableVersion}:${sky.slotUvDenominator}:${JSON.stringify(sky.slotTable)}`;
}
