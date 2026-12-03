import { HANG_HIT_TOLERANCE } from "@/config/events/christmas.hang.config";
import { worldToCylindricalCoord, type NormalizedCylindricalCoord } from "@/core/coordinates/CylindricalCoord";
import { parsePersistableCoord } from "@/core/coordinates/validateCoord";
import type { TreeSlot } from "@/core/ritual/ritualStateMachine";
import type { PublicCreation } from "@/services/api/creationTypes";
import {
  bandHeight,
  bandOfTier,
  isTreeTierId,
  nearestFreeSlot,
  slotsOfBand,
  snapToSlot,
  tierCountForBands,
  tierDepthFromTop,
  tierShape,
  tiersOfBand,
  treeSlotKey,
  treeTierGeometry,
  type GrowingTreeConfig,
} from "./growingTree";

/*
 * MFW-107 (backlog 16.21): hang mode on the growing tree. Pure and three-free; not exported from the `@/core/world` barrel.
 * The open band, its free slots, an allocation-free ghost picker (same d² and tie rule as nearestFreeSlot), an analytic ray
 * against the tier frustums (no three.js Raycaster) and the per-tap resolution to a lattice slot. World points are inputs only:
 * every result is a parametric slot (invariant A).
 */

/** The band a new ornament hangs on. `virtual`: band N + 1, shown before the server opens it (never stored). */
export interface HangBand {
  readonly band: number;
  readonly virtual: boolean;
}

const HALF_TURN_DEG = 180;
const FULL_TURN_DEG = 360;
const NO_COORDS: readonly NormalizedCylindricalCoord[] = Object.freeze([]);

/** Parsed CYLINDRICAL_SURFACE coords of `items` (spline, planar or invalid coords are skipped). */
export function occupiedTreeCoords(items: readonly PublicCreation[] | undefined): readonly NormalizedCylindricalCoord[] {
  if (!items || items.length === 0) return NO_COORDS;
  const out: NormalizedCylindricalCoord[] = [];
  for (const item of items) {
    const parsed = parsePersistableCoord(item.coord);
    if (parsed.ok && parsed.coord.mode === "CYLINDRICAL_SURFACE") out.push(parsed.coord);
  }
  return Object.freeze(out);
}

const FREE_CACHE = new WeakMap<GrowingTreeConfig, WeakMap<readonly PublicCreation[], Map<number, readonly TreeSlot[]>>>();

function computeFreeSlots(tree: GrowingTreeConfig, band: number, items: readonly PublicCreation[]): readonly TreeSlot[] {
  const slots = slotsOfBand(tree, band);
  const taken = new Set<string>();
  for (const coord of occupiedTreeCoords(items)) {
    const snapped = snapToSlot(tree, coord);
    if (snapped !== null && bandOfTier(tree, snapped.tierId) === band) taken.add(treeSlotKey(snapped));
  }
  if (taken.size === 0) return slots;
  return Object.freeze(slots.filter((s) => !taken.has(treeSlotKey(s))));
}

/**
 * The lattice slots of `band` not taken by a (snapped) CYLINDRICAL coord of `items` on that band. `undefined` (a virtual band)
 * → every slot. Memoized per (tree, items array, band); frozen.
 */
export function treeFreeSlots(tree: GrowingTreeConfig, band: number, items: readonly PublicCreation[] | undefined): readonly TreeSlot[] {
  if (items === undefined) return slotsOfBand(tree, band);
  let perTree = FREE_CACHE.get(tree);
  if (!perTree) {
    perTree = new WeakMap();
    FREE_CACHE.set(tree, perTree);
  }
  let perItems = perTree.get(items);
  if (!perItems) {
    perItems = new Map();
    perTree.set(items, perItems);
  }
  const cached = perItems.get(band);
  if (cached) return cached;
  const result = computeFreeSlots(tree, band, items);
  perItems.set(band, result);
  return result;
}

/**
 * The open band (open-questions rows 70/71, DRAFT): band n (the lowest band) once its items are loaded and it has a visible free
 * slot, else a virtual band n + 1 while the tree may grow; null while band n is not loaded, or when n = maxBands is full.
 */
export function openHangBand(
  tree: GrowingTreeConfig,
  n: number,
  streamed: Readonly<Record<number, readonly PublicCreation[]>>,
): HangBand | null {
  const items = streamed[n];
  if (items === undefined) return null;
  if (treeFreeSlots(tree, n, items).length > 0) return { band: n, virtual: false };
  if (n + 1 <= tree.maxBands) return { band: n + 1, virtual: true };
  return null;
}

/** Allocation-free nearest-free-slot picker of one band (the ghost). */
export interface HangSlotPicker {
  readonly band: number;
  readonly slots: readonly TreeSlot[];
  /** Index into `slots` of the free slot nearest (angleDeg, depth) in tree space; −1 when there is none. */
  pick(angleDeg: number, depth: number): number;
}

/** Circular angle difference in [0°, 180°] (same expression as growingTree.ts). */
function angleDiffDeg(a: number, b: number): number {
  const d = (((a - b) % FULL_TURN_DEG) + FULL_TURN_DEG) % FULL_TURN_DEG;
  return Math.min(d, FULL_TURN_DEG - d);
}

/**
 * nearestFreeSlot over precomputed free slots: d² = arc² (at the slot radius) + Δdepth², the lowest index with the strictly
 * smallest d² wins, the depth is clamped into the band. Per-slot angle / depth / radius live in Float64Arrays; pick allocates nothing.
 */
export function createHangSlotPicker(tree: GrowingTreeConfig, band: number, freeSlots: readonly TreeSlot[]): HangSlotPicker {
  const count = freeSlots.length;
  const angles = new Float64Array(count);
  const depths = new Float64Array(count);
  const radii = new Float64Array(count);
  freeSlots.forEach((s, i) => {
    const shape = tierShape(tree, s.tierId);
    angles[i] = s.angleDeg;
    // Same expressions as growingTree.ts coordDepth / slotDistanceSq (identical doubles).
    depths[i] = tierDepthFromTop(tree, s.tierId) + (1 - s.heightRatio) * shape.height;
    radii[i] = shape.bottomRadius + (shape.topRadius - shape.bottomRadius) * s.heightRatio;
  });
  const top = tierDepthFromTop(tree, tiersOfBand(tree, band)[0]);
  const bottom = top + bandHeight(tree, band);
  return {
    band,
    slots: freeSlots,
    pick(angleDeg: number, depth: number): number {
      if (count === 0 || !Number.isFinite(angleDeg) || !Number.isFinite(depth)) return -1;
      const d0 = Math.min(Math.max(depth, top), bottom);
      let best = -1;
      let bestD = Number.POSITIVE_INFINITY;
      for (let i = 0; i < count; i++) {
        const arc = (radii[i] * angleDiffDeg(angleDeg, angles[i]) * Math.PI) / HALF_TURN_DEG;
        const dd = d0 - depths[i];
        const d = arc * arc + dd * dd;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      return best;
    },
  };
}

/** The tier frustums a hang ray is tested against (tiers of `bands` in a tree of n bands). */
export interface TreeRayTargets {
  readonly n: number;
  readonly bands: readonly number[];
  readonly tierIds: Float64Array;
  readonly baseYs: Float64Array;
  readonly heights: Float64Array;
  readonly bottomRadii: Float64Array;
  readonly topRadii: Float64Array;
}

export function createTreeRayTargets(tree: GrowingTreeConfig, n: number, bands: readonly number[]): TreeRayTargets {
  const tiers: number[] = [];
  for (const b of bands) for (const t of tiersOfBand(tree, b)) tiers.push(t);
  const len = tiers.length;
  const targets = {
    n,
    bands: Object.freeze([...bands]),
    tierIds: new Float64Array(len),
    baseYs: new Float64Array(len),
    heights: new Float64Array(len),
    bottomRadii: new Float64Array(len),
    topRadii: new Float64Array(len),
  };
  tiers.forEach((t, i) => {
    const g = treeTierGeometry(tree, t, n);
    targets.tierIds[i] = t;
    targets.baseYs[i] = g.baseY;
    targets.heights[i] = g.height;
    targets.bottomRadii[i] = g.bottomRadius;
    targets.topRadii[i] = g.topRadius;
  });
  return Object.freeze(targets);
}

/** A ray hit on a tier side (mutable out-param, reused: no allocation per move). Never persisted (A). */
export interface TreeRayHit {
  x: number;
  y: number;
  z: number;
  tierId: number;
}

/** Technical: |A| below this share of |d|² is solved as the linear equation (a ray parallel to the cone's generator). */
const NEAR_LINEAR_EPSILON = 1e-12;

/**
 * Smallest t ≥ 0 at which o + t·d meets the side of a target frustum (y in [baseY, baseY + height], r(y) ≥ 0). Writes the hit into
 * `out` and returns true; returns false and leaves `out` unchanged on a miss. Never NaN; allocates nothing.
 */
export function intersectTreeRay(
  t: TreeRayTargets,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  out: TreeRayHit,
): boolean {
  if (
    !Number.isFinite(ox) ||
    !Number.isFinite(oy) ||
    !Number.isFinite(oz) ||
    !Number.isFinite(dx) ||
    !Number.isFinite(dy) ||
    !Number.isFinite(dz)
  ) {
    return false; // explicit checks: no array per call (the ghost casts per move / frame)
  }
  const dd = dx * dx + dy * dy + dz * dz;
  if (dd === 0) return false;
  let bestT = Number.POSITIVE_INFINITY;
  let bestTier = -1;
  const len = t.tierIds.length;
  for (let i = 0; i < len; i++) {
    const baseY = t.baseYs[i];
    const h = t.heights[i];
    const r0 = t.bottomRadii[i];
    const k = (t.topRadii[i] - r0) / h;
    // r(y) = r0 + k·(y − baseY); at the ray origin: ro.
    const ro = r0 + k * (oy - baseY);
    const a = dx * dx + dz * dz - k * k * dy * dy;
    const b = 2 * (ox * dx + oz * dz - k * ro * dy);
    const c = ox * ox + oz * oz - ro * ro;
    let t1 = Number.NaN;
    let t2 = Number.NaN;
    if (Math.abs(a) <= NEAR_LINEAR_EPSILON * dd) {
      if (b !== 0) t1 = -c / b;
    } else {
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(disc));
      t1 = q / a;
      if (q !== 0) t2 = c / q;
    }
    for (let j = 0; j < 2; j++) {
      const s = j === 0 ? t1 : t2;
      if (!Number.isFinite(s) || s < 0 || s >= bestT) continue;
      const y = oy + s * dy;
      if (y < baseY || y > baseY + h) continue;
      if (r0 + k * (y - baseY) < 0) continue;
      bestT = s;
      bestTier = i;
    }
  }
  if (bestTier < 0) return false;
  out.x = ox + bestT * dx;
  out.y = oy + bestT * dy;
  out.z = oz + bestT * dz;
  out.tierId = t.tierIds[bestTier];
  return true;
}

/** atan2(x, z) in degrees, in [0, 360) (0 = +Z, the CylindricalCoord front). */
export function hangAngleDeg(x: number, z: number): number {
  let a = (Math.atan2(x, z) * HALF_TURN_DEG) / Math.PI;
  if (a < 0) a += FULL_TURN_DEG;
  if (a >= FULL_TURN_DEG) a = 0;
  return a;
}

/**
 * The tap path (per tap; allocates): the ray hit → its surface coord (null off the surface) → the nearest free lattice slot of
 * `band` (null when the band is full). Only the returned slot leaves the 3D layer (invariant A).
 */
export function resolveHangTap(
  tree: GrowingTreeConfig,
  n: number,
  band: number,
  hit: TreeRayHit,
  occupied: readonly NormalizedCylindricalCoord[],
): TreeSlot | null {
  if (![hit.x, hit.y, hit.z].every(Number.isFinite)) return null;
  if (!isTreeTierId(tree, hit.tierId) || hit.tierId >= tierCountForBands(tree, n)) return null;
  const coord = worldToCylindricalCoord(
    { x: hit.x, y: hit.y, z: hit.z },
    treeTierGeometry(tree, hit.tierId, n),
    HANG_HIT_TOLERANCE,
  );
  if (coord === null) return null;
  return nearestFreeSlot(tree, coord, occupied, band);
}
