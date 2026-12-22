import { treeHullRadiusAtDepth, type GrowingTreeConfig } from "@/core/world/growingTree";
import { hangAngleDeg, intersectTreeRay, type TreeRayHit, type TreeRayTargets } from "@/core/world/treeHang";
import type { TreeRiseConfig } from "./treeGrowth";
import { treeTopY, type TreeBandMetrics } from "./treeRig";

/*
 * MFW-173 (backlog 16.49): the overview of the growing tree. Pure and three-free: how far to pull back for the free part of the screen,
 * the gesture that opens and closes it, the animated view (zoom and shift) and the spot a tap dives to. Render-only state, never
 * persisted (invariant A); no allocation in the per-frame functions.
 */

export interface TreeOverviewSpec {
  readonly villageRadius: number;
  readonly maxTreeHeight: number;
  readonly marginPx: number;
  readonly maxZoomShare: number;
}

/** A client rectangle, CSS px. */
export interface ScreenBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const boxArea = (b: ScreenBox) => Math.max(b.right - b.left, 0) * Math.max(b.bottom - b.top, 0);

/** The part of the scene the panel leaves free: above a bottom sheet, or beside a side panel (the larger of the two). */
export function freeSceneBox(scene: ScreenBox, panel: ScreenBox | null): ScreenBox {
  if (panel === null || boxArea(panel) === 0) return scene;
  const { left, top, right, bottom } = scene; // read, not spread: a DOMRect has no own properties
  const above = { left, top, right, bottom: Math.min(bottom, panel.top) };
  const beside = { left, top, right: Math.min(right, panel.left), bottom };
  return boxArea(above) >= boxArea(beside) ? above : beside;
}

export interface TreeOverviewFrame {
  /** CSS px per world unit. */
  readonly zoom: number;
  /** Shift of the view as a share of the scene's width and height, so the focus sits in the middle of the free box. */
  readonly shiftX: number;
  readonly shiftY: number;
  /** Depths the focus may travel: equal when the whole tree fits. */
  readonly minDepth: number;
  readonly maxDepth: number;
}

const DEG_TO_RAD = Math.PI / 180;

/** The overview of a tree of n bands in `free`. An unknown size (jsdom) keeps the focus in the middle at the largest overview zoom. */
export function treeOverviewFrame(
  m: TreeBandMetrics,
  n: number,
  scene: ScreenBox,
  free: ScreenBox,
  framedZoom: number,
  elevationDeg: number,
  spec: TreeOverviewSpec,
): TreeOverviewFrame {
  const cos = Math.cos(elevationDeg * DEG_TO_RAD);
  const front = spec.villageRadius * Math.sin(elevationDeg * DEG_TO_RAD);
  const top = treeTopY(m, n);
  const height = top + m.topMargin - m.groundY;
  const width = free.right - free.left - 2 * spec.marginPx;
  const tall = free.bottom - free.top - 2 * spec.marginPx;
  const known = width > 0 && tall > 0;
  const furthest = framedZoom * spec.maxZoomShare;
  const fitted = Math.min(width / (2 * spec.villageRadius), tall / (Math.min(height, spec.maxTreeHeight) * cos + front));
  const zoom = known ? Math.min(furthest, fitted) : furthest;
  // Heights on the view plane, from the ground at the trunk: the village's front edge up to the star.
  const middle = (height * cos - front) / 2;
  const spare = known ? Math.max((height * cos + front - tall / zoom) / 2, 0) : 0;
  const depthOf = (v: number) => top - m.groundY - v / cos;
  return {
    zoom,
    shiftX: known ? 1 / 2 - ((free.left + free.right) / 2 - scene.left) / (scene.right - scene.left) : 0,
    shiftY: known ? 1 / 2 - ((free.top + free.bottom) / 2 - scene.top) / (scene.bottom - scene.top) : 0,
    minDepth: depthOf(middle + spare),
    maxDepth: depthOf(middle - spare),
  };
}

export interface OverviewPullSpec {
  readonly enter: number;
  readonly leave: number;
}
/** One pinch or one turn of the wheel. */
export interface OverviewPull {
  /** Zoom of this gesture past the closest-out zoom (closed), or inwards (open). */
  excess: number;
  /** The gesture opened or closed the overview: the rest of it does nothing. */
  latched: boolean;
}

export function createOverviewPull(): OverviewPull {
  return { excess: 1, latched: false };
}
export function resetOverviewPull(pull: OverviewPull): void {
  pull.excess = 1;
  pull.latched = false;
}

/** `past` = the unclamped zoom factor over the smallest one. Below 1 the gesture asks for more than the ordinary zoom gives. */
export function pullsOverviewOpen(pull: OverviewPull, past: number, spec: OverviewPullSpec): boolean {
  if (pull.latched || !Number.isFinite(past)) return false;
  pull.excess = Math.min(pull.excess * past, 1);
  pull.latched = pull.excess <= spec.enter;
  return pull.latched;
}
export function pullsOverviewClosed(pull: OverviewPull, scale: number, spec: OverviewPullSpec): boolean {
  if (pull.latched || !Number.isFinite(scale)) return false;
  pull.excess = Math.max(pull.excess * scale, 1);
  pull.latched = pull.excess >= spec.leave;
  return pull.latched;
}

/** Zoom (as a logarithm, so it eases evenly) and shift, sprung with the camera flight's spring. */
export interface TreeViewState {
  zoom: number;
  shiftX: number;
  shiftY: number;
  targetZoom: number;
  targetShiftX: number;
  targetShiftY: number;
  /** Where the three values were at the start, and how far along they are (0 → 1). */
  fromLogZoom: number;
  fromShiftX: number;
  fromShiftY: number;
  progress: number;
  velocity: number;
  moving: boolean;
  /** The first frame after a start shows it without advancing (its delta covers the idle time before). */
  awaitingFirstFrame: boolean;
}

export function createTreeView(zoom: number): TreeViewState {
  return {
    zoom,
    shiftX: 0,
    shiftY: 0,
    targetZoom: zoom,
    targetShiftX: 0,
    targetShiftY: 0,
    fromLogZoom: 0,
    fromShiftX: 0,
    fromShiftY: 0,
    progress: 1,
    velocity: 0,
    moving: false,
    awaitingFirstFrame: false,
  };
}

function restTreeView(v: TreeViewState): void {
  v.zoom = v.targetZoom;
  v.shiftX = v.targetShiftX;
  v.shiftY = v.targetShiftY;
  v.progress = 1;
  v.velocity = 0;
  v.moving = false;
  v.awaitingFirstFrame = false;
}

/** Sends the view to a zoom and shift. `animate` false: an instant cut. */
export function aimTreeView(v: TreeViewState, zoom: number, shiftX: number, shiftY: number, animate: boolean): void {
  if (!(zoom > 0) || !Number.isFinite(zoom)) return;
  v.targetZoom = zoom;
  v.targetShiftX = shiftX;
  v.targetShiftY = shiftY;
  if (!animate) {
    restTreeView(v);
    return;
  }
  v.fromLogZoom = Math.log(v.zoom);
  v.fromShiftX = v.shiftX;
  v.fromShiftY = v.shiftY;
  v.progress = 0;
  v.velocity = 0;
  v.moving = true;
  v.awaitingFirstFrame = true;
}

const MS_PER_SECOND = 1000;

/** One frame. Returns true while the view still moves. */
export function stepTreeView(v: TreeViewState, dtMs: number, cfg: TreeRiseConfig): boolean {
  if (!v.moving) return false;
  if (v.awaitingFirstFrame || !(dtMs > 0)) {
    v.awaitingFirstFrame = false;
    return true;
  }
  for (let left = dtMs; left > 0; left -= cfg.stepMs) {
    const h = Math.min(left, cfg.stepMs) / MS_PER_SECOND;
    v.velocity += ((cfg.tension * (1 - v.progress) - cfg.friction * v.velocity) / cfg.mass) * h;
    v.progress += v.velocity * h;
    if (Math.abs(1 - v.progress) <= cfg.restEpsilon && Math.abs(v.velocity) <= cfg.restSpeed) {
      restTreeView(v);
      return false;
    }
  }
  v.zoom = Math.exp(v.fromLogZoom + (Math.log(v.targetZoom) - v.fromLogZoom) * v.progress);
  v.shiftX = v.fromShiftX + (v.targetShiftX - v.fromShiftX) * v.progress;
  v.shiftY = v.fromShiftY + (v.targetShiftY - v.fromShiftY) * v.progress;
  return true;
}

/** How far out the view is: 0 at the ordinary zoom, 1 in the overview. */
export function overviewShare(zoom: number, ordinaryZoom: number, overviewZoom: number): number {
  const all = Math.log(ordinaryZoom / overviewZoom);
  if (!(all > 0)) return 0;
  return Math.min(Math.max(Math.log(ordinaryZoom / zoom) / all, 0), 1);
}

export interface TreeRay {
  readonly ox: number;
  readonly oy: number;
  readonly oz: number;
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
}

/** A place on the tree: depth below the top of tier 0 and the side (0 = +Z). */
export interface TreeSpot {
  readonly depth: number;
  readonly angleDeg: number;
}

/**
 * The spot under a tap (per tap). `ray` is in the tree's space. A ray that passes the tree within `slop` world units counts as on the side
 * that faces the camera, at the height where it passes the trunk. Null further away.
 */
export function treeOverviewSpot(
  tree: GrowingTreeConfig,
  m: TreeBandMetrics,
  targets: TreeRayTargets,
  ray: TreeRay,
  slop: number,
): TreeSpot | null {
  const { ox, oy, oz, dx, dy, dz } = ray;
  const top = treeTopY(m, targets.n);
  const hit: TreeRayHit = { x: 0, y: 0, z: 0, tierId: 0 };
  if (intersectTreeRay(targets, ox, oy, oz, dx, dy, dz, hit)) return { depth: top - hit.y, angleDeg: hangAngleDeg(hit.x, hit.z) };
  const flat = dx * dx + dz * dz;
  if (!(flat > 0)) return null;
  const t = -(ox * dx + oz * dz) / flat; // closest to the trunk's axis
  const depth = top - (oy + t * dy);
  if (!(depth >= -m.topMargin - slop && depth <= top - m.groundY + slop)) return null;
  const off = Math.hypot(ox + t * dx, oz + t * dz);
  if (!(off <= treeHullRadiusAtDepth(tree, depth) + slop)) return null;
  return { depth, angleDeg: hangAngleDeg(-dx, -dz) };
}
