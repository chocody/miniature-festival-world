import {
  CAMERA_PAN_EASE_TIME_CONSTANT_MS,
  CAMERA_PAN_MAX_RELEASE_SPEED,
  CAMERA_PAN_RELEASE_IDLE_MS,
  DEFAULT_VIEW_YAW_RAD,
} from "@/config/camera.config";
import { ZONE_ID_MIN } from "@/config/world.config";
import { MS_PER_SECOND } from "@/core/coordinates/splineConstants";
import { wrapAngleRad } from "@/core/interaction";
import { bandHeight, type GrowingTreeConfig } from "@/core/world/growingTree";
import {
  coastAxisInto,
  dragAxisWithResistance,
  type CameraPoseTarget,
  type CameraRigPhase,
  type CoastAxis,
} from "./cameraRig";

/*
 * MFW-103 (backlog 16.17): the orbit + vertical-travel camera around the growing Christmas tree. The focus sits on the trunk axis;
 * it is kept as a DEPTH below the top of tier 0 (depth = treeTopY(N) − y), so when the tree grows (N + 1: every tier moves up by
 * one skirt band) the view stays on the same tiers. The camera orbits the axis at yaw ψ (0 = +Z, the CylindricalCoord front).
 * Render-only state, never persisted (invariant A). Pure, no three import; no allocation outside treeBandMetrics, treeRigBounds,
 * createTreeRigState and the get…Pose functions (per tap only): every per-move / per-frame function mutates in place.
 * MFW-137 (17.12): a second, additive horizontal mode "PAN" (TreeSkyRigConfig) for the New Year sky: no orbit, the focus pans along x
 * (clamped by the optional minPanX / maxPanX) and the camera keeps its yaw-free pose; the ORBIT paths below are unchanged.
 */

export interface TreeRigConfig {
  /** MFW-137: absent = ORBIT (every Christmas config). */
  readonly horizontal?: "ORBIT";
  /** Camera distance from the focus (world units). */
  readonly cameraDistance: number;
  /** Camera pitch above the horizontal (degrees). */
  readonly elevationDeg: number;
  /** Radius of the surface that follows the finger on a horizontal drag (world units). */
  readonly orbitDragRadius: number;
  /** World units of depth past a band boundary before the current band changes. */
  readonly bandSwitchHysteresis: number;
}

/** MFW-137: the sky rig config (horizontal pan, no orbit): the camera looks at (panX, focusY, focusZ). */
export interface TreeSkyRigConfig {
  readonly horizontal: "PAN";
  readonly cameraDistance: number;
  readonly elevationDeg: number;
  readonly bandSwitchHysteresis: number;
  /** World z of the focus (the sky plane). */
  readonly focusZ: number;
}

export type TreeRigAnyConfig = TreeRigConfig | TreeSkyRigConfig;

export interface TreeBandMetrics {
  readonly groundY: number;
  /** groundY + trunkHeight: the base of the lowest tier. */
  readonly crownBaseY: number;
  /** Height of band ZONE_ID_MIN (the crown). */
  readonly crownBandHeight: number;
  /** Height of every later band. */
  readonly skirtBandHeight: number;
  /** Band 1 extends this far above the top of tier 0 (the star). */
  readonly topMargin: number;
}

export interface TreeRigBounds {
  readonly minDepth: number;
  readonly maxDepth: number;
  /** MFW-137: PAN mode only; absent = unbounded. */
  readonly minPanX?: number;
  readonly maxPanX?: number;
}

export interface TreeRigPose {
  readonly yawRad: number;
  readonly depth: number;
}

export interface TreeRigState {
  yawRad: number;
  depth: number;
  phase: CameraRigPhase;
  /** Spring destination while FLIGHT (a rotate / travel started mid-flight builds on where it is going). */
  targetYawRad: number;
  targetDepth: number;
  /** COAST velocity of the orbit surface (world units per second, at orbitDragRadius). */
  velocityOrbit: number;
  /** COAST velocity of the depth (world units per second). */
  velocityDepth: number;
  /** MFW-137: focus x in PAN mode (0 in ORBIT mode). */
  panX: number;
  /** MFW-137: COAST velocity of panX (world units per second; 0 in ORBIT mode). */
  velocityPan: number;
  /** Timestamp (ms, PointerEvent.timeStamp clock) of the last drag move; NaN outside a drag. */
  lastDragTime: number;
  /** Set when user input interrupts a FLIGHT; TreeCameraRig calls api.stop() on its next frame and clears it. */
  stopFlightRequested: boolean;
}

const DEG_TO_RAD = Math.PI / 180;

/** Module scratch (never escapes): keeps the per-move / per-frame paths allocation-free. */
const scratchAxis: CoastAxis = { value: 0, velocity: 0 };

const clampBand = (b: number, n: number) => Math.min(Math.max(b, ZONE_ID_MIN), n);

/** Band heights of the tree (computed once per config; frozen). */
export function treeBandMetrics(tree: GrowingTreeConfig, topMargin: number): TreeBandMetrics {
  return Object.freeze({
    groundY: tree.groundY,
    crownBaseY: tree.groundY + tree.trunkHeight,
    crownBandHeight: bandHeight(tree, ZONE_ID_MIN),
    skirtBandHeight: bandHeight(tree, ZONE_ID_MIN + 1),
    topMargin,
  });
}

/** Top of tier 0 in a tree of n bands. */
export function treeTopY(m: TreeBandMetrics, n: number): number {
  return m.crownBaseY + m.crownBandHeight + (n - 1) * m.skirtBandHeight;
}

/** Depth of the top of band b: 0 for band 1, crown + (b − 2)·skirt after. Independent of n. */
export function bandTopDepth(m: TreeBandMetrics, b: number): number {
  return b <= ZONE_ID_MIN ? 0 : m.crownBandHeight + (b - ZONE_ID_MIN - 1) * m.skirtBandHeight;
}

/** Band whose depth span (lo, hi] holds `depth` (a boundary belongs to the upper band, as in treeWorldToCoord); clamped to [1, n]. */
export function bandAtDepth(m: TreeBandMetrics, n: number, depth: number): number {
  if (!Number.isFinite(depth) || depth <= m.crownBandHeight) return ZONE_ID_MIN;
  return clampBand(ZONE_ID_MIN + Math.ceil((depth - m.crownBandHeight) / m.skirtBandHeight), n);
}

/** Keeps `currentBand` while the depth is within h of its span; otherwise bandAtDepth. */
export function treeBandWithHysteresis(m: TreeBandMetrics, n: number, depth: number, currentBand: number, h: number): number {
  if (!Number.isFinite(depth)) return Number.isFinite(currentBand) ? clampBand(currentBand, n) : ZONE_ID_MIN;
  if (Number.isInteger(currentBand) && currentBand >= ZONE_ID_MIN && currentBand <= n) {
    const lo = currentBand === ZONE_ID_MIN ? Number.NEGATIVE_INFINITY : bandTopDepth(m, currentBand);
    const hi = currentBand === n ? Number.POSITIVE_INFINITY : bandTopDepth(m, currentBand + 1);
    if (lo - h < depth && depth <= hi + h) return currentBand;
  }
  return bandAtDepth(m, n, depth);
}

/** Focus depth of band b: the midpoint of its span (band 1 from the star margin, band n down to the ground). = growingTreeLayout().focusY. */
export function bandFocusDepth(m: TreeBandMetrics, n: number, b: number): number {
  const top = b <= ZONE_ID_MIN ? -m.topMargin : bandTopDepth(m, b);
  const bottom = b >= n ? treeTopY(m, n) - m.groundY : bandTopDepth(m, b + 1);
  return (top + bottom) / 2;
}

/** Soft depth bounds: the band-1 focus (star margin) to the band-n focus (the plaza). Frozen. */
export function treeRigBounds(m: TreeBandMetrics, n: number): TreeRigBounds {
  return Object.freeze({ minDepth: bandFocusDepth(m, n, ZONE_ID_MIN), maxDepth: bandFocusDepth(m, n, n) });
}

/**
 * MFW-107 (16.21): hang mode pins the depth on the open band's focus (min = max = bandFocusDepth(m, n, b)); the yaw stays free.
 * A vertical drag rubber-bands and the release returns to the focus. Frozen.
 */
export function treeHangBounds(m: TreeBandMetrics, n: number, b: number): TreeRigBounds {
  const depth = bandFocusDepth(m, n, b);
  return Object.freeze({ minDepth: depth, maxDepth: depth });
}

export function createTreeRigState(depth: number): TreeRigState {
  return {
    yawRad: DEFAULT_VIEW_YAW_RAD,
    depth,
    phase: "MANUAL",
    targetYawRad: DEFAULT_VIEW_YAW_RAD,
    targetDepth: depth,
    velocityOrbit: 0,
    velocityDepth: 0,
    panX: 0,
    velocityPan: 0,
    lastDragTime: Number.NaN,
    stopFlightRequested: false,
  };
}

/** World Y of the focus for a tree whose tier-0 top is `topY`. */
export function treeRigFocusY(rig: TreeRigState, topY: number): number {
  return topY - rig.depth;
}

/** User input takes the camera: a running flight is asked to stop, a coast ends. */
function takeTreeControl(rig: TreeRigState): void {
  if (rig.phase === "FLIGHT") rig.stopFlightRequested = true;
  rig.phase = "MANUAL";
  rig.velocityOrbit = 0;
  rig.velocityPan = 0;
  rig.velocityDepth = 0;
}

const panMin = (b: TreeRigBounds) => b.minPanX ?? Number.NEGATIVE_INFINITY;
const panMax = (b: TreeRigBounds) => b.maxPanX ?? Number.POSITIVE_INFINITY;

/** MFW-137: one PAN drag move: x pans the focus (rubber band past the pan bounds), y moves the depth as in ORBIT; the yaw is untouched. */
function applyTreeSkyDrag(
  rig: TreeRigState,
  dxPx: number,
  dyPx: number,
  zoom: number,
  timeMs: number,
  bounds: TreeRigBounds,
  cfg: TreeSkyRigConfig,
): void {
  const previousPan = rig.velocityPan;
  const previousDepth = rig.velocityDepth;
  takeTreeControl(rig);
  const panBefore = rig.panX;
  rig.panX = dragAxisWithResistance(rig.panX, -dxPx / zoom, panMin(bounds), panMax(bounds));
  const before = rig.depth;
  rig.depth = dragAxisWithResistance(
    rig.depth,
    -dyPx / (zoom * Math.cos(cfg.elevationDeg * DEG_TO_RAD)),
    bounds.minDepth,
    bounds.maxDepth,
  );

  const dt = timeMs - rig.lastDragTime;
  if (Number.isFinite(rig.lastDragTime) && dt > 0) {
    let vp = ((rig.panX - panBefore) / dt) * MS_PER_SECOND;
    let vd = ((rig.depth - before) / dt) * MS_PER_SECOND;
    const speed = Math.hypot(vp, vd);
    if (speed > CAMERA_PAN_MAX_RELEASE_SPEED) {
      const k = CAMERA_PAN_MAX_RELEASE_SPEED / speed;
      vp *= k;
      vd *= k;
    }
    rig.velocityPan = vp;
    rig.velocityDepth = vd;
  } else if (Number.isFinite(rig.lastDragTime)) {
    // dt ≤ 0 within the same drag: keep the previous velocity.
    rig.velocityPan = previousPan;
    rig.velocityDepth = previousDepth;
  }
  rig.lastDragTime = timeMs;
}

/**
 * One drag move of (dxPx, dyPx) CSS px at `zoom` (CSS px per world unit). Horizontal: the surface at orbitDragRadius follows the
 * finger (yaw wraps). Vertical: the trunk follows the finger (rubber band past the bounds). A bad zoom or delta changes nothing.
 */
export function applyTreeDrag(
  rig: TreeRigState,
  dxPx: number,
  dyPx: number,
  zoom: number,
  timeMs: number,
  bounds: TreeRigBounds,
  cfg: TreeRigAnyConfig,
): void {
  if (!Number.isFinite(zoom) || zoom <= 0 || !Number.isFinite(dxPx) || !Number.isFinite(dyPx)) return;
  if (cfg.horizontal === "PAN") {
    applyTreeSkyDrag(rig, dxPx, dyPx, zoom, timeMs, bounds, cfg);
    return;
  }
  const previousOrbit = rig.velocityOrbit;
  const previousDepth = rig.velocityDepth;
  takeTreeControl(rig);
  const ds = -dxPx / zoom;
  rig.yawRad = wrapAngleRad(rig.yawRad + ds / cfg.orbitDragRadius);
  const before = rig.depth;
  rig.depth = dragAxisWithResistance(
    rig.depth,
    -dyPx / (zoom * Math.cos(cfg.elevationDeg * DEG_TO_RAD)),
    bounds.minDepth,
    bounds.maxDepth,
  );

  const dt = timeMs - rig.lastDragTime;
  if (Number.isFinite(rig.lastDragTime) && dt > 0) {
    let vo = (ds / dt) * MS_PER_SECOND;
    let vd = ((rig.depth - before) / dt) * MS_PER_SECOND;
    const speed = Math.hypot(vo, vd);
    if (speed > CAMERA_PAN_MAX_RELEASE_SPEED) {
      const k = CAMERA_PAN_MAX_RELEASE_SPEED / speed;
      vo *= k;
      vd *= k;
    }
    rig.velocityOrbit = vo;
    rig.velocityDepth = vd;
  } else if (Number.isFinite(rig.lastDragTime)) {
    // dt ≤ 0 within the same drag: keep the previous velocity.
    rig.velocityOrbit = previousOrbit;
    rig.velocityDepth = previousDepth;
  }
  rig.lastDragTime = timeMs;
}

const outsideDepth = (rig: TreeRigState, bounds: TreeRigBounds) => rig.depth < bounds.minDepth || rig.depth > bounds.maxDepth;
const outsidePanX = (rig: TreeRigState, bounds: TreeRigBounds) => rig.panX < panMin(bounds) || rig.panX > panMax(bounds);

/** Ends a drag. Returns true when a COAST (release ease-out or return into bounds) was started. */
export function endTreeDrag(rig: TreeRigState, timeMs: number | null, bounds: TreeRigBounds, reducedMotion: boolean): boolean {
  if (
    timeMs === null ||
    !Number.isFinite(rig.lastDragTime) ||
    timeMs - rig.lastDragTime > CAMERA_PAN_RELEASE_IDLE_MS ||
    reducedMotion
  ) {
    rig.velocityOrbit = 0;
    rig.velocityPan = 0;
    rig.velocityDepth = 0;
  }
  const outside = outsideDepth(rig, bounds);
  if (outside) rig.velocityDepth = 0;
  const outsidePan = outsidePanX(rig, bounds);
  if (outsidePan) rig.velocityPan = 0;
  rig.lastDragTime = Number.NaN;
  if (reducedMotion) {
    // Invariant F: no ease-out, an instant cut back into bounds.
    rig.depth = Math.min(bounds.maxDepth, Math.max(bounds.minDepth, rig.depth));
    rig.panX = Math.min(panMax(bounds), Math.max(panMin(bounds), rig.panX));
    rig.phase = "MANUAL";
    return false;
  }
  if (rig.velocityOrbit !== 0 || rig.velocityPan !== 0 || rig.velocityDepth !== 0 || outside || outsidePan) {
    rig.phase = "COAST";
    return true;
  }
  rig.phase = "MANUAL";
  return false;
}

/** Advances a COAST by dtMs. Returns true while the camera is still moving. */
export function stepTreeRig(rig: TreeRigState, dtMs: number, bounds: TreeRigBounds, cfg: TreeRigAnyConfig): boolean {
  if (rig.phase !== "COAST" || !Number.isFinite(dtMs) || dtMs <= 0) return rig.phase === "COAST";
  const decay = Math.exp(-dtMs / CAMERA_PAN_EASE_TIME_CONSTANT_MS);
  if (cfg.horizontal === "PAN") {
    // MFW-137: depth as in ORBIT; panX coasts inside the pan bounds; the yaw is untouched.
    coastAxisInto(rig.depth, rig.velocityDepth, bounds.minDepth, bounds.maxDepth, decay, scratchAxis);
    rig.depth = scratchAxis.value;
    rig.velocityDepth = scratchAxis.velocity;
    coastAxisInto(rig.panX, rig.velocityPan, panMin(bounds), panMax(bounds), decay, scratchAxis);
    rig.panX = scratchAxis.value;
    rig.velocityPan = scratchAxis.velocity;
    const panMoving = rig.velocityPan !== 0 || rig.velocityDepth !== 0 || outsideDepth(rig, bounds) || outsidePanX(rig, bounds);
    if (!panMoving) rig.phase = "MANUAL";
    return panMoving;
  }
  coastAxisInto(rig.depth, rig.velocityDepth, bounds.minDepth, bounds.maxDepth, decay, scratchAxis);
  rig.depth = scratchAxis.value;
  rig.velocityDepth = scratchAxis.velocity;
  coastAxisInto(0, rig.velocityOrbit, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, decay, scratchAxis);
  rig.yawRad = wrapAngleRad(rig.yawRad + scratchAxis.value / cfg.orbitDragRadius);
  rig.velocityOrbit = scratchAxis.velocity;
  const moving = rig.velocityOrbit !== 0 || rig.velocityDepth !== 0 || outsideDepth(rig, bounds);
  if (!moving) rig.phase = "MANUAL";
  return moving;
}

/** Two-finger twist: adds deltaRad to the yaw (wrapped). A non-finite delta is ignored. */
export function twistTreeRig(rig: TreeRigState, deltaRad: number): void {
  if (!Number.isFinite(deltaRad)) return;
  takeTreeControl(rig);
  rig.yawRad = wrapAngleRad(rig.yawRad + deltaRad);
}

function cutTreeRigToValues(rig: TreeRigState, yawRad: number, depth: number): void {
  rig.yawRad = yawRad;
  rig.depth = depth;
  rig.targetYawRad = yawRad;
  rig.targetDepth = depth;
  rig.phase = "MANUAL";
  rig.velocityOrbit = 0;
  rig.velocityPan = 0;
  rig.velocityDepth = 0;
  rig.lastDragTime = Number.NaN;
}

/** MFW-174: puts the camera at a depth at once: a running flight or coast ends, the yaw stays. */
export function placeTreeRigAtDepth(rig: TreeRigState, depth: number): void {
  if (rig.phase === "FLIGHT") rig.stopFlightRequested = true;
  cutTreeRigToValues(rig, rig.yawRad, depth);
}

/** Outside the bounds (e.g. after the band count changed), cuts to the clamped depth; inside, a no-op. */
export function clampTreeRigDepth(rig: TreeRigState, bounds: TreeRigBounds): void {
  if (outsideDepth(rig, bounds)) placeTreeRigAtDepth(rig, Math.min(bounds.maxDepth, Math.max(bounds.minDepth, rig.depth)));
}

const baseYaw = (rig: TreeRigState) => (rig.phase === "FLIGHT" ? rig.targetYawRad : rig.yawRad);
const baseDepth = (rig: TreeRigState) => (rig.phase === "FLIGHT" ? rig.targetDepth : rig.depth);

/** Destination of one rotate-button step; builds on the running flight's destination, so taps accumulate. */
export function getTreeRotateStepPose(rig: TreeRigState, deltaRad: number): TreeRigPose {
  return { yawRad: baseYaw(rig) + deltaRad, depth: baseDepth(rig) };
}

/** The focus of band b (clamped to [1, n]), keeping the yaw. */
export function getTreeBandPose(rig: TreeRigState, m: TreeBandMetrics, n: number, b: number): TreeRigPose {
  return { yawRad: baseYaw(rig), depth: bandFocusDepth(m, n, clampBand(b, n)) };
}

/** One navigator step: the focus of the band next to the one under the (destination) focus. */
export function getTreeTravelStepPose(rig: TreeRigState, m: TreeBandMetrics, n: number, delta: -1 | 1): TreeRigPose {
  return getTreeBandPose(rig, m, n, bandAtDepth(m, n, baseDepth(rig)) + delta);
}

/** The CUSTOMIZE hero pose: back to DEFAULT_VIEW_YAW_RAD the short way, at the focus of band b. */
export function getTreeCustomizePose(rig: TreeRigState, m: TreeBandMetrics, n: number, b: number): TreeRigPose {
  const yaw = baseYaw(rig);
  return { yawRad: yaw + wrapAngleRad(DEFAULT_VIEW_YAW_RAD - yaw), depth: bandFocusDepth(m, n, clampBand(b, n)) };
}

/**
 * MFW-111: the Find My pose: the focus of band b (clamped to [1, n]) and the yaw that faces the ornament at angleDeg, reached the
 * shorter way from the current (or flight-destination) yaw. The camera at yaw ψ sits toward (sin ψ, cos ψ) and the coord puts the
 * ornament at (sin a, cos a), so ψ = a faces it. A non-finite angleDeg keeps the yaw (depth only).
 */
export function getTreeFindMyPose(rig: TreeRigState, m: TreeBandMetrics, n: number, b: number, angleDeg: number): TreeRigPose {
  const base = baseYaw(rig);
  const yawRad = Number.isFinite(angleDeg) ? base + wrapAngleRad(angleDeg * DEG_TO_RAD - base) : base;
  return { yawRad, depth: bandFocusDepth(m, n, clampBand(b, n)) };
}

/**
 * MFW-170: the signed yaw from the camera to the direction `angleRad` on the tree, the way round the camera is going: along the running
 * flight, else the shorter way. It is 0 when the camera faces it.
 */
export function treeRigYawTo(rig: TreeRigState, angleRad: number): number {
  const base = baseYaw(rig);
  return base - rig.yawRad + wrapAngleRad(angleRad - base);
}

export function beginTreeRigFlight(rig: TreeRigState, to: TreeRigPose): void {
  rig.phase = "FLIGHT";
  rig.targetYawRad = to.yawRad;
  rig.targetDepth = to.depth;
  rig.velocityOrbit = 0;
  rig.velocityDepth = 0;
  rig.lastDragTime = Number.NaN;
  rig.stopFlightRequested = false;
}

/**
 * Ends a FLIGHT whose spring rested at (yawRad, depth): when that is the flight's destination (within `epsilon`), the rig takes
 * the destination exactly and becomes MANUAL. Returns true when it ended the flight. Any other phase, or a rest elsewhere (an
 * interrupted flight), is a no-op.
 */
export function endTreeRigFlight(rig: TreeRigState, yawRad: number, depth: number, epsilon: number): boolean {
  if (rig.phase !== "FLIGHT") return false;
  if (!(Math.abs(yawRad - rig.targetYawRad) <= epsilon) || !(Math.abs(depth - rig.targetDepth) <= epsilon)) return false;
  rig.yawRad = rig.targetYawRad;
  rig.depth = rig.targetDepth;
  rig.phase = "MANUAL";
  return true;
}

export function copyTreePoseIntoRig(rig: TreeRigState, yawRad: number, depth: number): void {
  rig.yawRad = yawRad;
  rig.depth = depth;
}

/** Instant cut (reduced motion, first band): pose = target, MANUAL, no velocity. */
export function cutTreeRigTo(rig: TreeRigState, to: TreeRigPose): void {
  cutTreeRigToValues(rig, to.yawRad, to.depth);
}

/**
 * Places the camera at (D·cosα·sinψ, focusY + D·sinα, D·cosα·cosψ) looking at (0, focusY, 0) (numeric lookAt: no allocation).
 * At ψ = 0 this is CHRISTMAS_CAMERA_OFFSET + (0, focusY, 0).
 */
export function applyTreeRigPose(rig: TreeRigState, cfg: TreeRigAnyConfig, topY: number, camera: CameraPoseTarget): void {
  if (cfg.horizontal === "PAN") {
    // MFW-137: (panX, fy + D·sin a, focusZ + D·cos a) looking at (panX, fy, focusZ).
    const pa = cfg.elevationDeg * DEG_TO_RAD;
    const fy = topY - rig.depth;
    camera.position.set(rig.panX, fy + cfg.cameraDistance * Math.sin(pa), cfg.focusZ + cfg.cameraDistance * Math.cos(pa));
    camera.lookAt(rig.panX, fy, cfg.focusZ);
    camera.updateMatrixWorld();
    return;
  }
  const a = cfg.elevationDeg * DEG_TO_RAD;
  const horizontal = cfg.cameraDistance * Math.cos(a);
  const focusY = topY - rig.depth;
  camera.position.set(horizontal * Math.sin(rig.yawRad), focusY + cfg.cameraDistance * Math.sin(a), horizontal * Math.cos(rig.yawRad));
  camera.lookAt(0, focusY, 0);
  camera.updateMatrixWorld();
}
