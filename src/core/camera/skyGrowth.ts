import {
  applyTreeGrowthToRig,
  cutTreeRise,
  startTreeRise,
  treeGrowthRise,
  type TreeGrowthCameraOutcome,
  type TreeRiseState,
} from "./treeGrowth";
import type { TreeBandMetrics, TreeRigState } from "./treeRig";

/*
 * MFW-143 (backlog 17.18): the sky rises when the zone count grows. It only sequences the 16.23 functions of treeGrowth.ts on the sky
 * metrics (zone n = band n, treeTopY = the top of zone 1), so the rise is (N₁ − N₀) · SKY_ROW_PITCH. Render-only: stored coords and
 * store state never change (invariants A, B). Pure, three-free; allocates only what applyTreeGrowthToRig returns, once per growth.
 */

const NO_GROWTH: TreeGrowthCameraOutcome = Object.freeze({ followsNewest: false, flyTo: null });

/**
 * Call once per change of the display zone count prevN → nextN. A growth applies the 16.23 camera rule to `rig` and starts the rise
 * (the camera rides it unless the viewer follows the newest zone; instant under reduced motion). A shrink cuts the rise. A repeat or
 * a non-finite count changes nothing. MFW-178: `keepPlace` (zoomed in on a star) rides the rise from any zone and never follows the newest.
 */
export function applySkyGrowth(
  rig: TreeRigState,
  rise: TreeRiseState,
  m: TreeBandMetrics,
  prevN: number,
  nextN: number,
  reducedMotion: boolean,
  keepPlace = false,
): TreeGrowthCameraOutcome {
  if (!Number.isFinite(prevN) || !Number.isFinite(nextN) || nextN === prevN) return NO_GROWTH;
  if (nextN < prevN) {
    cutTreeRise(rise);
    return NO_GROWTH;
  }
  const outcome = keepPlace ? NO_GROWTH : applyTreeGrowthToRig(rig, m, prevN, nextN);
  startTreeRise(rise, treeGrowthRise(m, prevN, nextN), !outcome.followsNewest, reducedMotion);
  return outcome;
}
