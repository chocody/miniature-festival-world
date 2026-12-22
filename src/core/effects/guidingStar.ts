import { treeCoordDepth, treeHullRadiusAtDepth, type GrowingTreeConfig } from "@/core/world/growingTree";
import type { NormalizedCylindricalCoord } from "@/core/coordinates/CylindricalCoord";

/*
 * MFW-170 (backlog 16.48): the small star that leads the way to an ornament. Its pose is derived per frame from the stored coord, its own
 * timeline and the camera, and is never persisted (invariants A, B). The camera's spring covers any distance in about the same short
 * time, so the star is steered relative to the view: it swings to the leading side, then glides back onto the ornament. That keeps it in
 * view and ahead of the camera however far they travel. Tree space: angle, radius, depth below the top of tier 0 (a growing tree changes
 * none of them). Pure, three-free; nothing is allocated after createGuidingStar.
 */

export interface GuidingStarPathSpec {
  /** Duration of a hop to an ornament already in front, and of a full flight. */
  readonly hopMs: number;
  readonly flightMs: number;
  /** Yaw / depth to travel from which a flight counts as a full one. */
  readonly fullYawRad: number;
  readonly fullDepth: number;
  /** The clock advances at most this much per frame, as the camera's spring does: on a slow device both slow down together. */
  readonly frameCapMs: number;
  /** While the camera still flies, the star waits at this share of its way. */
  readonly holdAt: number;
  /** Distance from the hull of the tree while it flies. */
  readonly clearance: number;
  /** Share of the way after which it closes in on the ornament's own radius. */
  readonly closeInAt: number;
  /** How far it swings to the leading side: a hop, a full flight, and the limit that keeps it on the near side of the tree. */
  readonly hopLeadRad: number;
  readonly flightLeadRad: number;
  readonly maxLeadRad: number;
  /** A hop rises by hopRise; a flight runs ahead up or down by flightReach. */
  readonly hopRise: number;
  readonly flightReach: number;
  /** Shares of the half view it stays inside while it flies. The HUD covers the top corners and, on a phone, the bottom. */
  readonly viewSide: number;
  readonly viewTop: number;
  readonly viewBottom: number;
  /** The landing point: the middle of the ornament, seen from its hook. */
  readonly landOut: number;
  readonly landDrop: number;
  readonly popInMs: number;
  /** After landing the star swells to landGrow and goes. */
  readonly landMs: number;
  readonly landGrow: number;
  readonly pulse: number;
  readonly pulseMs: number;
  readonly rockRad: number;
  readonly rockMs: number;
}

/** The camera as the star needs it (written into one reused object per frame). */
export interface GuidingStarView {
  /** Camera yaw and focus depth, tree space. */
  yawRad: number;
  depth: number;
  /** Signed yaw the camera still has to turn to face the target, the way it is going (treeRigYawTo). */
  yawLeftRad: number;
  readonly elevationRad: number;
  /** Half extents of the view plane (world units). */
  halfWidth: number;
  halfHeight: number;
  /** The camera flight is running. */
  flying: boolean;
}

export type GuidingStarPhase = "idle" | "lead" | "land";

export interface GuidingStarState {
  phase: GuidingStarPhase;
  /** Runs only on steps, at most frameCapMs each; the trail uses it too. */
  clockMs: number;
  lastMs: number;
  /** True until the first frame after a start: that frame reads where the star starts and which way it goes. */
  fresh: boolean;
  elapsedMs: number;
  durationMs: number;
  targetAngleRad: number;
  targetDepth: number;
  targetRadius: number;
  /** Relative to the view where it started: yaw, depth. */
  fromLeadRad: number;
  fromDrop: number;
  fromRadius: number;
  /** Signed swing to the leading side and signed depth reach of this flight. */
  swingRad: number;
  reach: number;
  /** The current pose: relative to the view, and in tree space. */
  leadRad: number;
  drop: number;
  radius: number;
  angleRad: number;
  depth: number;
  scale: number;
  spinRad: number;
}

/** "landed" exactly once per flight, on the step it reaches the ornament. */
export type GuidingStarEvent = "none" | "landed";

const DEG_TO_RAD = Math.PI / 180;

export function createGuidingStar(): GuidingStarState {
  return {
    phase: "idle",
    clockMs: 0,
    lastMs: Number.NaN,
    fresh: false,
    elapsedMs: 0,
    durationMs: 0,
    targetAngleRad: 0,
    targetDepth: 0,
    targetRadius: 0,
    fromLeadRad: 0,
    fromDrop: 0,
    fromRadius: 0,
    swingRad: 0,
    reach: 0,
    leadRad: 0,
    drop: 0,
    radius: 0,
    angleRad: 0,
    depth: 0,
    scale: 0,
    spinRad: 0,
  };
}

/** Leads to `target`. A star on its way turns to the new ornament from where it is; otherwise it starts in the middle of the view. */
export function startGuidingStar(
  s: GuidingStarState,
  target: NormalizedCylindricalCoord,
  tree: GrowingTreeConfig,
  spec: GuidingStarPathSpec,
): void {
  const shape = target.tierId < tree.crownTiers.length ? tree.crownTiers[target.tierId] : tree.skirtTier;
  s.targetAngleRad = target.angleDeg * DEG_TO_RAD;
  s.targetDepth = treeCoordDepth(tree, target) + spec.landDrop;
  s.targetRadius = shape.bottomRadius + (shape.topRadius - shape.bottomRadius) * target.heightRatio + spec.landOut;
  if (s.phase !== "lead") {
    s.scale = 0;
    s.phase = "lead";
    s.lastMs = Number.NaN;
    s.radius = Number.NaN; // no pose yet
  }
  s.fresh = true;
  s.elapsedMs = 0;
}

export function cancelGuidingStar(s: GuidingStarState): void {
  s.phase = "idle";
  s.scale = 0;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (u: number) => u * u * (3 - 2 * u);
/** 0 at both ends and 1 at a third of the way: off at once, back gently. */
const swell = (u: number) => (27 / 4) * u * (1 - u) * (1 - u);
/** Eases in past 1 and settles on it. */
const popIn = (u: number) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;

/** Advances the shared clock; returns the step (0 on the first frame after an idle time). */
export function tickGuidingClock(s: GuidingStarState, nowMs: number, frameCapMs: number): number {
  const dt = Number.isNaN(s.lastMs) ? 0 : clamp(nowMs - s.lastMs, 0, frameCapMs);
  s.lastMs = nowMs;
  s.clockMs += dt;
  return dt;
}

/** The depth, from the focus, of a point `forward` in front of the trunk that shows at screen height `up` (view-plane units). */
const dropAt = (up: number, forward: number, elevationRad: number) =>
  -(up + forward * Math.sin(elevationRad)) / Math.cos(elevationRad);

function begin(s: GuidingStarState, view: GuidingStarView, tree: GrowingTreeConfig, spec: GuidingStarPathSpec): void {
  if (Number.isNaN(s.radius)) {
    s.radius = treeHullRadiusAtDepth(tree, view.depth) + spec.clearance;
    s.leadRad = 0;
    s.drop = dropAt(0, s.radius, view.elevationRad);
  }
  s.fromLeadRad = s.leadRad;
  s.fromDrop = s.drop;
  s.fromRadius = s.radius;
  const down = s.targetDepth - view.depth;
  const yawShare = Math.min(1, Math.abs(view.yawLeftRad) / spec.fullYawRad);
  const depthShare = Math.min(1, Math.abs(down) / spec.fullDepth);
  s.durationMs = mix(spec.hopMs, spec.flightMs, Math.max(yawShare, depthShare));
  s.swingRad = (view.yawLeftRad < 0 ? -1 : 1) * mix(spec.hopLeadRad, spec.flightLeadRad, yawShare);
  s.reach = mix(-spec.hopRise, Math.sign(down) * spec.flightReach, depthShare);
}

/** One frame: the pose at `dtMs` later (from tickGuidingClock). Allocation-free. */
export function stepGuidingStar(
  s: GuidingStarState,
  dtMs: number,
  view: GuidingStarView,
  tree: GrowingTreeConfig,
  spec: GuidingStarPathSpec,
): GuidingStarEvent {
  if (s.phase === "idle") return "none";
  if (s.fresh) {
    s.fresh = false;
    begin(s, view, tree, spec);
  } else {
    s.elapsedMs += dtMs;
  }
  if (s.phase === "land" && s.elapsedMs >= spec.landMs) {
    cancelGuidingStar(s);
    return "none";
  }
  if (s.phase === "lead" && view.flying) s.elapsedMs = Math.min(s.elapsedMs, spec.holdAt * s.durationMs);
  const u = s.phase === "land" ? 1 : Math.min(1, s.elapsedMs / s.durationMs);
  const near = smooth(u);
  const arc = swell(u);

  const maxLead = Math.min(spec.maxLeadRad, Math.asin(Math.min(1, (spec.viewSide * view.halfWidth) / (tree.skirtTier.bottomRadius + spec.clearance))));
  const lead = mix(s.fromLeadRad, clamp(view.yawLeftRad, -maxLead, maxLead), near) + s.swingRad * arc;
  s.leadRad = clamp(lead, -maxLead, maxLead);

  const focusToTarget = s.targetDepth - view.depth;
  const flightRadius = treeHullRadiusAtDepth(tree, view.depth + s.drop) + spec.clearance;
  const closeIn = smooth(clamp((u - spec.closeInAt) / (1 - spec.closeInAt), 0, 1));
  s.radius = mix(mix(s.fromRadius, flightRadius, smooth(clamp(u / spec.closeInAt, 0, 1))), s.targetRadius, closeIn);
  // The view limits open up at the end, so an ornament near the edge is still reached.
  const forward = s.radius * Math.cos(s.leadRad);
  const highest = dropAt(mix(spec.viewTop, 1, closeIn) * view.halfHeight, forward, view.elevationRad);
  const lowest = dropAt(-mix(spec.viewBottom, 1, closeIn) * view.halfHeight, forward, view.elevationRad);
  s.drop = clamp(mix(s.fromDrop, clamp(focusToTarget, highest, lowest), near) + s.reach * arc, highest, lowest);

  s.angleRad = view.yawRad + s.leadRad;
  s.depth = view.depth + s.drop;
  s.spinRad = spec.rockRad * Math.sin((2 * Math.PI * s.clockMs) / spec.rockMs);
  if (s.phase === "land") {
    const k = s.elapsedMs / spec.landMs;
    s.scale = mix(1, spec.landGrow, Math.min(1, 3 * k)) * (1 - k * k);
    return "none";
  }
  const pop = Math.max(popIn(Math.min(1, s.elapsedMs / spec.popInMs)), Math.min(1, s.scale));
  s.scale = pop * (1 + spec.pulse * Math.sin((2 * Math.PI * s.clockMs) / spec.pulseMs));
  if (u < 1) return "none";
  s.phase = "land";
  s.elapsedMs = 0;
  return "landed";
}
