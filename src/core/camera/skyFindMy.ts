import { ZONE_ID_MIN } from "@/config/world.config";
import type { PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import { skyCoordToWorld, type ConstellationSkyConfig } from "@/core/world/constellationSky";
import { createTreeRiseState, cutTreeRise, stepTreeRise, type TreeRiseConfig, type TreeRiseState } from "./treeGrowth";
import { bandFocusDepth, type TreeBandMetrics, type TreeRigState } from "./treeRig";

/*
 * MFW-144 (backlog 17.19): Find My in the New Year sky. The camera pose that centres a star: the zone's focus depth (the 16.17 band
 * focus) and the star's world x (derived from the stored PLANAR_ZONE coord, invariants A, B; never persisted). The horizontal move
 * is a second flight on the 16.23 integrator (offset = panX − target, springing to 0) that SkyCameraRig steps in its one frame
 * loop; reduced motion is an instant cut. Pure: no three, no React; step / begin / cut allocate nothing.
 */

export interface SkyFindMyPose {
  readonly depth: number;
  readonly panX: number;
}

export interface SkyPanFlightState {
  active: boolean;
  targetPanX: number;
  /** offset = rig.panX − targetPanX, springing to 0. */
  readonly spring: TreeRiseState;
}

/** The Find My pose of a star at `coord` in zone `zoneId` of `zoneCount`. The zone is clamped to [ZONE_ID_MIN, zoneCount]; never throws. */
export function skyFindMyPose(
  m: TreeBandMetrics,
  sky: ConstellationSkyConfig,
  zoneCount: number,
  zoneId: number,
  coord: PlanarZoneCoord,
): SkyFindMyPose {
  const count = Math.max(ZONE_ID_MIN, Math.floor(zoneCount));
  const zone = Math.min(Math.max(zoneId, ZONE_ID_MIN), count);
  const x = Number.isFinite(coord.u) && Number.isFinite(coord.v) ? skyCoordToWorld(sky, coord, zone, count).x : Number.NaN;
  const half = sky.zoneWidth / 2;
  const panX = Number.isFinite(x) ? Math.min(Math.max(x, sky.centerX - half), sky.centerX + half) : sky.centerX;
  return { depth: bandFocusDepth(m, count, zone), panX };
}

export function createSkyPanFlight(): SkyPanFlightState {
  return { active: false, targetPanX: 0, spring: createTreeRiseState() };
}

/** Ends the flight where it is (rig.panX is left alone). */
export function cancelSkyPanFlight(pan: SkyPanFlightState): void {
  pan.active = false;
  cutTreeRise(pan.spring);
}

/** Starts (or retargets) a pan flight to `toPanX`; a running flight keeps its velocity. A non-finite target is a no-op. */
export function beginSkyPanFlight(rig: TreeRigState, pan: SkyPanFlightState, toPanX: number): void {
  if (!Number.isFinite(toPanX)) return;
  rig.velocityPan = 0;
  if (toPanX === rig.panX) {
    cancelSkyPanFlight(pan);
    return;
  }
  pan.targetPanX = toPanX;
  pan.spring.offset = rig.panX - toPanX;
  if (!pan.active) pan.spring.velocity = 0;
  pan.spring.cameraRides = true;
  pan.spring.awaitingFirstFrame = true;
  pan.active = true;
}

/** Advances the pan flight by dtMs. Returns true while it moves; at rest rig.panX is exactly the target and the flight is inactive. */
export function stepSkyPanFlight(rig: TreeRigState, pan: SkyPanFlightState, dtMs: number, reducedMotion: boolean, cfg: TreeRiseConfig): boolean {
  if (!pan.active) return false;
  const moving = stepTreeRise(pan.spring, dtMs, reducedMotion, cfg);
  rig.panX = pan.targetPanX + pan.spring.offset;
  if (!moving) {
    rig.panX = pan.targetPanX;
    pan.active = false;
  }
  return moving;
}

/** Instant cut: rig.panX = toPanX (when finite) and the flight ends. */
export function cutSkyPanFlight(rig: TreeRigState, pan: SkyPanFlightState, toPanX: number): void {
  if (Number.isFinite(toPanX)) rig.panX = toPanX;
  cancelSkyPanFlight(pan);
}
