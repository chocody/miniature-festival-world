import { FALLING_LEAF_LOOK, TAP_SHAKE_WIND } from "@/config/gimmicks.config";
import type { WorldVec3 } from "@/core/coordinates";
import { GOLDEN_ANGLE_RAD } from "@/core/effects/reactionCurves";
import type { InstanceTransform } from "@/core/world";

/*
 * MFW-72 / MFW-84: where the chimney smoke and the falling leaves of each house / tree start. Derived once from a resolved layout and
 * existing constants (never per frame); render-time only — NEVER persisted or sent (invariant A). MFW-114: moved out of
 * sceneEffectAnchors.ts (which re-exports them) with no river assumption, so any scene (the Christmas plaza, New Year) can use them.
 */

/**
 * One smoke origin per house (MFW-84): the chimney top `chimneyTopLocal` (house-local) through the house transform — world = position
 * + scale·(c.x·cos yaw + c.z·sin yaw, c.y, −c.x·sin yaw + c.z·cos yaw) — plus liftY. This is the three.js Y rotation that
 * composeInstanceMatrix uses (local +Z → (sin yaw, 0, cos yaw)). Frozen.
 */
export function buildHouseSmokeOrigins(
  houses: readonly InstanceTransform[],
  chimneyTopLocal: Readonly<{ x: number; y: number; z: number }>,
  liftY: number,
): readonly WorldVec3[] {
  const c = chimneyTopLocal;
  return Object.freeze(
    houses.map((h) => {
      const cos = Math.cos(h.yawRad);
      const sin = Math.sin(h.yawRad);
      return Object.freeze({
        x: h.position.x + h.scale * (c.x * cos + c.z * sin),
        y: h.position.y + h.scale * c.y + liftY,
        z: h.position.z + h.scale * (-c.x * sin + c.z * cos),
      });
    }),
  );
}

/** Floats per leaf slot in TreeLeafAnchor.paths: spawn x, y, z, landing x, y, z. */
export const TREE_LEAF_PATH_STRIDE = 6;

/** The precomputed leaf paths of one tree (stretch-0 world-view space; the writer adds s·T). Render-time only (invariant A). */
export interface TreeLeafAnchor {
  readonly treeIndex: number;
  readonly slots: number;
  readonly paths: Float64Array; // TREE_LEAF_PATH_STRIDE floats per slot (float64: landing heights exact to the bank profile)
}

/** A tree crown (the box over its clumps): centre and largest half-extent, world-view space. */
export interface LeafCrown {
  readonly center: WorldVec3;
  readonly radius: number;
}

/**
 * One tree's leaf paths. Slot k: angle = (k + treeIndex/2)·GOLDEN_ANGLE_RAD; spawn = crown centre + (cos·spawnRadiusRatio,
 * −spawnDropRatio, sin·spawnRadiusRatio)·crownRadius; landing xz = spawn xz + wind·driftDistance; landing y = surfaceY(lx, lz) +
 * FALLING_LEAF_LOOK.restLiftY. crown null → { treeIndex, slots: 0, paths: Float64Array(0) }. slots not an integer ≥ 0 → RangeError.
 * Frozen; deterministic.
 */
export function buildLeafAnchor(
  treeIndex: number,
  crown: LeafCrown | null,
  slots: number,
  surfaceY: (x: number, z: number) => number,
): TreeLeafAnchor {
  if (!Number.isInteger(slots) || slots < 0) throw new RangeError("slots must be an integer >= 0");
  if (crown === null) return Object.freeze({ treeIndex, slots: 0, paths: new Float64Array(0) });
  const L = FALLING_LEAF_LOOK;
  const paths = new Float64Array(slots * TREE_LEAF_PATH_STRIDE);
  const r = crown.radius;
  for (let k = 0; k < slots; k++) {
    const angle = (k + treeIndex / 2) * GOLDEN_ANGLE_RAD;
    const sx = crown.center.x + Math.cos(angle) * L.spawnRadiusRatio * r;
    const sy = crown.center.y - L.spawnDropRatio * r;
    const sz = crown.center.z + Math.sin(angle) * L.spawnRadiusRatio * r;
    const lx = sx + TAP_SHAKE_WIND.windDirX * L.driftDistance;
    const lz = sz + TAP_SHAKE_WIND.windDirZ * L.driftDistance;
    const ly = surfaceY(lx, lz) + L.restLiftY;
    paths.set([sx, sy, sz, lx, ly, lz], k * TREE_LEAF_PATH_STRIDE);
  }
  return Object.freeze({ treeIndex, slots, paths });
}
