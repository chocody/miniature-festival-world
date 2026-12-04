import { bandAtDepth, bandFocusDepth, treeTopY, type TreeBandMetrics, type TreeRigPose, type TreeRigState } from "./treeRig";

/*
 * MFW-109 (backlog 16.23): the tree rises when the band count grows. Every tree-anchored object is placed at its nominal position
 * for the new band count N₁ and offset by `rise.offset`, which starts at −Δ (Δ = treeTopY(N₁) − treeTopY(N₀), so nothing jumps) and
 * springs to 0. Stored coords never change (invariants A, B): the offset is render-only. A viewer at the newest band is held in world
 * space and ends on the new newest band; anyone else keeps their depth from the top of the tree and rides the rise.
 * Pure, three-free, no Date.now; no allocation except applyTreeGrowthToRig (once per growth) and createTreeRiseState.
 */

export interface TreeRiseConfig {
  /** react-spring units, time in seconds. */
  readonly mass: number;
  readonly tension: number;
  readonly friction: number;
  /** Fixed integration step (ms). */
  readonly stepMs: number;
  /** |offset| at or below this … */
  readonly restEpsilon: number;
  /** … and |velocity| at or below this (units/s) → snap to 0. */
  readonly restSpeed: number;
}

export interface TreeRiseState {
  /** World Y added to the tree-anchored group: −Δ at a start, springs to 0. */
  offset: number;
  /** d(offset)/dt, world units per second. */
  velocity: number;
  /** The camera top includes the offset (a viewer keeping their depth). */
  cameraRides: boolean;
  /** The first frame after a start shows it without advancing. */
  awaitingFirstFrame: boolean;
}

export interface TreeGrowthCameraOutcome {
  readonly followsNewest: boolean;
  readonly flyTo: TreeRigPose | null;
}

const MS_PER_SECOND = 1000;

const NO_GROWTH: TreeGrowthCameraOutcome = Object.freeze({ followsNewest: false, flyTo: null });

export function createTreeRiseState(): TreeRiseState {
  return { offset: 0, velocity: 0, cameraRides: true, awaitingFirstFrame: false };
}

/** treeTopY(nextN) − treeTopY(prevN) for a growth (nextN > prevN, both finite); 0 otherwise. */
export function treeGrowthRise(m: TreeBandMetrics, prevN: number, nextN: number): number {
  if (!Number.isFinite(prevN) || !Number.isFinite(nextN) || !(nextN > prevN)) return 0;
  const d = treeTopY(m, nextN) - treeTopY(m, prevN);
  return Number.isFinite(d) ? d : 0;
}

/** Ends any rise at once: offset 0, no velocity; cameraRides is unchanged. */
export function cutTreeRise(rise: TreeRiseState): void {
  rise.offset = 0;
  rise.velocity = 0;
  rise.awaitingFirstFrame = false;
}

/** Starts (or extends) a rise of deltaY. Reduced motion: no rise at all (invariant F). */
export function startTreeRise(rise: TreeRiseState, deltaY: number, cameraRides: boolean, reducedMotion: boolean): void {
  if (!Number.isFinite(deltaY) || deltaY <= 0) return;
  if (reducedMotion) {
    cutTreeRise(rise);
    rise.cameraRides = cameraRides;
    return;
  }
  if ((rise.offset !== 0 || rise.velocity !== 0) && rise.cameraRides !== cameraRides) {
    rise.offset = 0;
    rise.velocity = 0;
  }
  rise.offset -= deltaY;
  rise.cameraRides = cameraRides;
  rise.awaitingFirstFrame = true;
}

/** Advances the rise by dtMs (fixed substeps, semi-implicit Euler). Returns true while it is still moving. */
export function stepTreeRise(rise: TreeRiseState, dtMs: number, reducedMotion: boolean, cfg: TreeRiseConfig): boolean {
  if (rise.offset === 0 && rise.velocity === 0) {
    rise.awaitingFirstFrame = false;
    return false;
  }
  if (reducedMotion) {
    cutTreeRise(rise);
    return false;
  }
  if (rise.awaitingFirstFrame) {
    rise.awaitingFirstFrame = false;
    return true;
  }
  if (!Number.isFinite(dtMs) || dtMs <= 0) return true;
  let remaining = dtMs;
  while (remaining > 0) {
    const stepMs = remaining < cfg.stepMs ? remaining : cfg.stepMs;
    remaining -= stepMs;
    const h = stepMs / MS_PER_SECOND;
    const a = (-cfg.tension * rise.offset - cfg.friction * rise.velocity) / cfg.mass;
    rise.velocity += a * h;
    rise.offset += rise.velocity * h;
    if (Math.abs(rise.offset) <= cfg.restEpsilon && Math.abs(rise.velocity) <= cfg.restSpeed) {
      rise.offset = 0;
      rise.velocity = 0;
      return false;
    }
  }
  return true;
}

/** The top of tier 0 the camera is placed against: it includes the offset only while the camera rides the rise. */
export function treeRiseCameraTopY(m: TreeBandMetrics, n: number, rise: TreeRiseState): number {
  return treeTopY(m, n) + (rise.cameraRides ? rise.offset : 0);
}

/**
 * The camera rule, called once per growth prevN → nextN. A viewer whose focus (or flight destination) is in band prevN is held in
 * world space (depth += Δ) and ends on band nextN; anyone else is left untouched (depth is measured from the top, so they keep their
 * place on the tree and ride the rise).
 */
export function applyTreeGrowthToRig(
  rig: TreeRigState,
  m: TreeBandMetrics,
  prevN: number,
  nextN: number,
): TreeGrowthCameraOutcome {
  const delta = treeGrowthRise(m, prevN, nextN);
  if (delta === 0) return NO_GROWTH;
  const flight = rig.phase === "FLIGHT";
  const base = flight ? rig.targetDepth : rig.depth;
  if (bandAtDepth(m, prevN, base) !== prevN) return NO_GROWTH;
  const dest = bandAtDepth(m, nextN, base + delta) === nextN ? base + delta : bandFocusDepth(m, nextN, nextN);
  if (flight) {
    const yaw = rig.targetYawRad;
    rig.stopFlightRequested = true;
    // The same field writes as cutTreeRigTo: MANUAL, no velocity.
    const depth = rig.depth + delta;
    rig.targetYawRad = rig.yawRad;
    rig.depth = depth;
    rig.targetDepth = depth;
    rig.phase = "MANUAL";
    rig.velocityOrbit = 0;
    rig.velocityDepth = 0;
    rig.lastDragTime = Number.NaN;
    return { followsNewest: true, flyTo: { yawRad: yaw, depth: dest } };
  }
  rig.depth += delta;
  rig.targetDepth += delta;
  return { followsNewest: true, flyTo: dest === rig.depth ? null : { yawRad: rig.yawRad, depth: dest } };
}
