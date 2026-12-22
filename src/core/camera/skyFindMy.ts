import { ZONE_ID_MIN } from "@/config/world.config";
import type { PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import { skyCoordToWorld, type ConstellationSkyConfig } from "@/core/world/constellationSky";
import { createTreeRiseState, cutTreeRise, stepTreeRise, type TreeRiseConfig, type TreeRiseState } from "./treeGrowth";
import { bandFocusDepth, cutTreeRigTo, treeTopY, type TreeBandMetrics, type TreeRigBounds, type TreeRigState } from "./treeRig";

/*
 * MFW-144 (backlog 17.19): Find My in the New Year sky. The camera pose that centres a star: its depth below the sky top and its
 * world x (derived from the stored PLANAR_ZONE coord, invariants A, B; never persisted). The horizontal move
 * is a second flight on the 16.23 integrator (offset = panX − target, springing to 0) that SkyCameraRig steps in its one frame
 * loop; reduced motion is an instant cut. Pure: no three, no React; step / begin / cut allocate nothing.
 *
 * MFW-178: the camera also zooms in on the star and stays there. The zoom is a factor on the framed zoom, sprung in log space (equal
 * steps look equal) by the same integrator. `held` = zoomed in on a star; releaseSkyZoom lets it go back to 1. Zoomed in, the rig sits on
 * the star, which may lie outside the rig's normal bounds; while the zoom goes back, stepSkyZoom eases the rig into them.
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

/**
 * The Find My pose of a star at `coord` in zone `zoneId` of `zoneCount`: the star itself is the focus (MFW-178; the zoomed view may leave
 * the rig's bounds, see stepSkyZoom). The zone is clamped to [ZONE_ID_MIN, zoneCount]; a non-finite coord gives the zone's focus. Never throws.
 */
export function skyFindMyPose(
  m: TreeBandMetrics,
  sky: ConstellationSkyConfig,
  zoneCount: number,
  zoneId: number,
  coord: PlanarZoneCoord,
): SkyFindMyPose {
  const count = Math.max(ZONE_ID_MIN, Math.floor(zoneCount));
  const zone = Math.min(Math.max(zoneId, ZONE_ID_MIN), count);
  if (!Number.isFinite(coord.u) || !Number.isFinite(coord.v)) return { depth: bandFocusDepth(m, count, zone), panX: sky.centerX };
  const at = skyCoordToWorld(sky, coord, zone, count);
  return { depth: treeTopY(m, count) - at.y, panX: at.x };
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

export interface SkyZoomState {
  /** Zoomed in on a star (or on the way there); false = the normal view (or on the way back). */
  held: boolean;
  /** ln of the factor the zoom goes to. */
  target: number;
  /** ln of the factor of the last star: the zoom's weight is measured against it. */
  peak: number;
  /** offset = ln(factor) − target, springing to 0. */
  readonly spring: TreeRiseState;
  /** Where the rig was released: its way back into the bounds starts here. */
  releaseDepth: number;
  releasePanX: number;
}

export function createSkyZoom(): SkyZoomState {
  return { held: false, target: 0, peak: 0, spring: createTreeRiseState(), releaseDepth: 0, releasePanX: 0 };
}

/** The factor on the framed zoom; exactly 1 in the normal view. */
export function skyZoomFactor(z: SkyZoomState): number {
  return Math.exp(z.target + z.spring.offset);
}

/** 0 in the normal view, 1 when zoomed in on the star. */
export function skyZoomWeight(z: SkyZoomState): number {
  return z.peak > 0 ? Math.min(1, Math.max(0, (z.target + z.spring.offset) / z.peak)) : 0;
}

export function isSkyZoomMoving(z: SkyZoomState): boolean {
  return z.spring.offset !== 0 || z.spring.velocity !== 0;
}

function springSkyZoomTo(z: SkyZoomState, target: number): void {
  z.spring.offset += z.target - target;
  z.target = target;
  z.spring.awaitingFirstFrame = true;
}

/** Zooms in to `factor` (> 1) from wherever the zoom is. */
export function beginSkyZoom(z: SkyZoomState, factor: number, reducedMotion: boolean): void {
  if (!(factor > 1) || !Number.isFinite(factor)) return;
  z.held = true;
  z.peak = Math.log(factor);
  springSkyZoomTo(z, z.peak);
  if (reducedMotion) cutTreeRise(z.spring);
}

/** Lets the zoom go back to 1 from wherever it is. No-op (false) when it is not held. Reduced motion: the next step is the normal view. */
export function releaseSkyZoom(z: SkyZoomState, rig: TreeRigState): boolean {
  if (!z.held) return false;
  z.held = false;
  z.releaseDepth = rig.depth;
  z.releasePanX = rig.panX;
  springSkyZoomTo(z, 0);
  return true;
}

/** Instant cut to the normal view: factor 1 and the rig inside its bounds. */
export function cutSkyZoom(z: SkyZoomState, rig: TreeRigState, bounds: TreeRigBounds): void {
  if (!z.held && !isSkyZoomMoving(z)) return;
  z.held = false;
  z.target = 0;
  cutTreeRise(z.spring);
  const depth = Math.min(bounds.maxDepth, Math.max(bounds.minDepth, rig.depth));
  rig.panX = clampPan(rig.panX, bounds);
  if (depth !== rig.depth || rig.phase !== "MANUAL") cutTreeRigTo(rig, { yawRad: rig.yawRad, depth });
}

const clampPan = (x: number, b: TreeRigBounds) => Math.min(b.maxPanX ?? x, Math.max(b.minPanX ?? x, x));

/**
 * Advances the zoom by dtMs; returns true while it moves. On the way back the bounds close in from the point of release with the zoom,
 * so the rig is inside them when the zoom ends. A running flight keeps its own axis (it ends inside).
 */
export function stepSkyZoom(
  z: SkyZoomState,
  rig: TreeRigState,
  panFlying: boolean,
  bounds: TreeRigBounds,
  dtMs: number,
  reducedMotion: boolean,
  cfg: TreeRiseConfig,
): boolean {
  if (!isSkyZoomMoving(z)) return false;
  const moving = stepTreeRise(z.spring, dtMs, reducedMotion, cfg);
  if (z.held) return moving;
  const w = skyZoomWeight(z);
  const ease = (from: number, inside: number) => inside + (from - inside) * w;
  if (rig.phase !== "FLIGHT") {
    const lo = ease(Math.min(z.releaseDepth, bounds.minDepth), bounds.minDepth);
    const hi = ease(Math.max(z.releaseDepth, bounds.maxDepth), bounds.maxDepth);
    rig.depth = Math.min(hi, Math.max(lo, rig.depth));
  }
  if (!panFlying && bounds.minPanX !== undefined && bounds.maxPanX !== undefined) {
    const lo = ease(Math.min(z.releasePanX, bounds.minPanX), bounds.minPanX);
    const hi = ease(Math.max(z.releasePanX, bounds.maxPanX), bounds.maxPanX);
    rig.panX = Math.min(hi, Math.max(lo, rig.panX));
  }
  return moving;
}
