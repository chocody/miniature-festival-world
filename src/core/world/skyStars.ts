import { STAR_SIZE_RANGE, STAR_TWINKLE_PHASE_STEP, type StarTwinkleSpec } from "@/config/events/newYear.stars.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { ZONE_ITEM_CAP, ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import type { PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import { parsePersistableCoord } from "@/core/coordinates/validateCoord";
import { parseStarAppearance } from "@/core/customization/starAppearance";
import type { PublicCreation } from "@/services/api/creationTypes";
import { skySlots, skyZoneCapacity, snapToSkySlot, type ConstellationSkyConfig } from "./constellationSky";
import { linearStreamedZoneIds } from "./riverStretches";

/*
 * MFW-138 (backlog 17.13): which public wish stars of the streamed sky zones shine, and their twinkle. Pure and three-free. Every
 * world position is derived at render time from the stored PLANAR_ZONE coord and the zone count (skyCoordToWorld; invariants A, B),
 * never kept here. Not exported from the `@/core/world` barrel (the New Year chunk must not pull the river modules).
 */

/** One kept star of a zone: its stored coord (never a position) and its twinkle phase. */
export interface SkyStarPlacement {
  readonly id: string;
  readonly design: StarDesignId;
  readonly zoneId: number;
  readonly coord: PlanarZoneCoord;
  /** In [0, 1): offset of this star's twinkle cycle. */
  readonly twinklePhase: number;
  /** This star's own size: a factor of SKY_STAR_WORLD_SCALE (skyStarSize). */
  readonly size: number;
}

export interface SkyStarPlan {
  readonly zones: readonly number[];
  /** Every design key is present; stars ordered by zone (in `zones` order), then by placement order. */
  readonly byDesign: Readonly<Record<StarDesignId, readonly SkyStarPlacement[]>>;
  readonly total: number;
}

/**
 * The zones that draw stars: the nearest zones of the streamed window, linearStreamedZoneIds(zone, N, r) with
 * r = min(ZONE_STREAM_LOAD_RADIUS, floor((renderedZoneMax − 1) / 2)), in that function's order (the ornamentBands rule).
 */
export function skyStarZones(view: { readonly zoneCount: number; readonly zone: number }, renderedZoneMax: number): readonly number[] {
  if (!Number.isInteger(renderedZoneMax) || renderedZoneMax < 1) {
    throw new RangeError(`renderedZoneMax must be an integer >= 1, got ${renderedZoneMax}`);
  }
  const r = Math.min(ZONE_STREAM_LOAD_RADIUS, Math.floor((renderedZoneMax - 1) / 2));
  return linearStreamedZoneIds(view.zone, view.zoneCount, r);
}

const frac = (x: number) => x - Math.floor(x);

/** frac((zoneId × capacity + slot index) × STAR_TWINKLE_PHASE_STEP); the slot is the one the coord snaps to (index 0 if none). */
export function skyStarTwinklePhase(sky: ConstellationSkyConfig, zoneId: number, coord: PlanarZoneCoord): number {
  const slot = snapToSkySlot(sky, coord);
  const i = slot === null ? 0 : Math.max(0, skySlots(sky).indexOf(slot));
  return frac((zoneId * skyZoneCapacity(sky) + i) * STAR_TWINKLE_PHASE_STEP);
}

const UINT32 = 4294967296;

/**
 * MFW-178: the size of the star at `coord` in `zoneId`, a factor in STAR_SIZE_RANGE. Hashed from the zone and the stored coord, so a
 * star keeps its size on every device and visit, and two stars never share one by position in a list.
 */
export function skyStarSize(sky: ConstellationSkyConfig, zoneId: number, coord: PlanarZoneCoord): number {
  const d = sky.slotUvDenominator;
  let h = Math.imul(zoneId, 0x9e3779b1) ^ Math.imul(Math.round(coord.u * d), 0x85ebca6b) ^ Math.imul(Math.round(coord.v * d), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return STAR_SIZE_RANGE.min + ((STAR_SIZE_RANGE.max - STAR_SIZE_RANGE.min) * ((h ^ (h >>> 15)) >>> 0)) / UINT32;
}

interface CachedZone {
  readonly zoneId: number;
  readonly result: readonly SkyStarPlacement[];
}
const PLACEMENT_CACHE = new WeakMap<ConstellationSkyConfig, WeakMap<readonly PublicCreation[], CachedZone>>();

function computeZonePlacements(sky: ConstellationSkyConfig, zoneId: number, items: readonly PublicCreation[]): readonly SkyStarPlacement[] {
  const out: SkyStarPlacement[] = [];
  for (const item of items) {
    if (out.length >= ZONE_ITEM_CAP) break; // invariant E: at most ZONE_ITEM_CAP per zone
    if (item.zoneId !== zoneId) continue;
    const parsed = parsePersistableCoord(item.coord);
    if (!parsed.ok || parsed.coord.mode !== "PLANAR_ZONE") continue;
    const appearance = parseStarAppearance(item.appearance);
    if (!appearance.ok) continue;
    const coord = parsed.coord;
    out.push(
      Object.freeze({
        id: item.id,
        design: appearance.appearance.design,
        zoneId,
        coord,
        twinklePhase: skyStarTwinklePhase(sky, zoneId, coord),
        size: skyStarSize(sky, zoneId, coord),
      }),
    );
  }
  return Object.freeze(out);
}

/**
 * The kept stars of zone `zoneId`, in item order: item.zoneId = zoneId, a valid PLANAR_ZONE coord and a valid star appearance; at most
 * ZONE_ITEM_CAP. Bad items are dropped, never thrown. Memoized per (sky, items array): the same array and zone return the same
 * frozen result.
 */
export function zoneStarPlacements(sky: ConstellationSkyConfig, zoneId: number, items: readonly PublicCreation[]): readonly SkyStarPlacement[] {
  let perSky = PLACEMENT_CACHE.get(sky);
  if (!perSky) {
    perSky = new WeakMap();
    PLACEMENT_CACHE.set(sky, perSky);
  }
  const cached = perSky.get(items);
  if (cached && cached.zoneId === zoneId) return cached.result;
  const result = computeZonePlacements(sky, zoneId, items);
  perSky.set(items, { zoneId, result });
  return result;
}

/** Groups the stars of the given zones by design. A zone without a streamed entry contributes nothing. */
export function collectSkyStars(
  sky: ConstellationSkyConfig,
  zones: readonly number[],
  streamed: Readonly<Record<number, readonly PublicCreation[]>>,
): SkyStarPlan {
  const byDesign = Object.fromEntries(STAR_DESIGN_IDS.map((d) => [d, [] as SkyStarPlacement[]])) as Record<
    StarDesignId,
    SkyStarPlacement[]
  >;
  let total = 0;
  for (const zone of zones) {
    const items = streamed[zone];
    if (!items) continue;
    for (const p of zoneStarPlacements(sky, zone, items)) {
      byDesign[p.design].push(p);
      total += 1;
    }
  }
  for (const d of STAR_DESIGN_IDS) Object.freeze(byDesign[d]);
  return Object.freeze({ zones: Object.freeze([...zones]), byDesign: Object.freeze(byDesign), total });
}

/** Twinkle scale factor in [minScale, 1]: 1 at the cycle start, minScale half a period later. Allocation-free (per frame). */
export function twinkleScale(nowMs: number, phase: number, spec: StarTwinkleSpec): number {
  const t = (nowMs % spec.periodMs) / spec.periodMs + phase;
  return 1 - (1 - spec.minScale) * 0.5 * (1 - Math.cos(2 * Math.PI * t));
}

/**
 * Writes the 16 column-major floats of one star's instance matrix at array[offset…]: uniform `scale`, identity rotation (every sky
 * rect has axes +x / +y and normal +z, the star's outward axis), translation (x, y, z). Allocates nothing.
 */
export function writeSkyStarMatrix(array: Float32Array, offset: number, x: number, y: number, z: number, scale: number): void {
  array[offset] = scale;
  array[offset + 1] = 0;
  array[offset + 2] = 0;
  array[offset + 3] = 0;
  array[offset + 4] = 0;
  array[offset + 5] = scale;
  array[offset + 6] = 0;
  array[offset + 7] = 0;
  array[offset + 8] = 0;
  array[offset + 9] = 0;
  array[offset + 10] = scale;
  array[offset + 11] = 0;
  array[offset + 12] = x;
  array[offset + 13] = y;
  array[offset + 14] = z;
  array[offset + 15] = 1;
}
