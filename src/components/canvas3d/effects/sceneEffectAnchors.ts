import type { RiverLane } from "@/core/coordinates";
import {
  bankSurfaceY,
  riverFrameAt,
  type BankPlacement,
  type BankProfilePoint,
  type FoliageInstance,
  type FoliageOwnerRef,
  type InstanceTransform,
} from "@/core/world";
import { buildLeafAnchor, type TreeLeafAnchor } from "./effectAnchors";
import { foliageBody } from "./propTapTargets";

// MFW-114: the smoke origins, the leaf-path stride and the anchor type moved to effectAnchors.ts (no river assumption).
export { TREE_LEAF_PATH_STRIDE, buildHouseSmokeOrigins, type TreeLeafAnchor } from "./effectAnchors";

/*
 * MFW-72 / MFW-84: where the chimney smoke and the falling leaves of each house / tree start, in stretch-0 world-view space. Derived
 * once from the resolved layout and existing constants (never per frame); render-time only — NEVER persisted or sent (invariant A).
 */

export interface TreeLeafAnchorInput {
  readonly trees: readonly BankPlacement[];
  readonly trunks: readonly InstanceTransform[]; // one per tree (same order)
  readonly clumps: readonly FoliageInstance[]; // the FULL crown clumps
  readonly clumpOwners: readonly FoliageOwnerRef[]; // parallel to clumps
  readonly clumpLumpAmplitude: number;
  readonly channel: RiverLane;
  readonly bankProfile: readonly BankProfilePoint[];
  readonly slots: number;
}

/**
 * One anchor per tree (treeIndex = i). Crown = the box over tree i's FULL clumps (foliageBody, no trunk base). Slot k: angle =
 * (k + i/2)·GOLDEN_ANGLE_RAD; spawn = crown centre + (cos·spawnRadiusRatio, −spawnDropRatio, sin·spawnRadiusRatio)·crownRadius;
 * landing xz = spawn xz + wind·driftDistance; landing y = bankSurfaceY(profile, offset) + restLiftY with offset = side·((x − c.x)·right.x
 * + (z − c.z)·right.z) − channel.width / 2 at the tree's river frame (the farthest tree stands on the bank slope, D8). A tree without
 * clumps gets slots 0. Deterministic.
 */
export function buildTreeLeafAnchors(input: TreeLeafAnchorInput): readonly TreeLeafAnchor[] {
  const { trees, trunks, clumps, clumpOwners, clumpLumpAmplitude, channel, bankProfile, slots } = input;
  if (trees.length !== trunks.length) throw new RangeError("trees and trunks must have the same length");
  if (!Number.isInteger(slots) || slots < 0) throw new RangeError("slots must be an integer >= 0");
  return Object.freeze(
    trees.map((tree, i) => {
      const crown = foliageBody(clumps, clumpOwners, "tree", i, clumpLumpAmplitude, null);
      const { centerline: c, right } = riverFrameAt(channel, tree.progress);
      const surfaceY = (lx: number, lz: number) =>
        bankSurfaceY(bankProfile, tree.side * ((lx - c.x) * right.x + (lz - c.z) * right.z) - channel.width / 2);
      return buildLeafAnchor(i, crown, slots, surfaceY);
    }),
  );
}
