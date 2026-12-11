import { DEFAULT_VIEW_YAW_RAD } from "@/config/camera.config";
import {
  applyTreeDrag,
  createTreeRigState,
  endTreeDrag,
  stepTreeRig,
  type TreeRigBounds,
  type TreeRigConfig,
  type TreeRigState,
} from "./treeRig";

/*
 * MFW-167 (backlog 17-32; owner 2026-12-11: "หมุนไม่ได้"): the New Year plaza turntable. A sideways drag that starts on the plaza
 * turns the village ring around the plaza centre with the Christmas orbit's drag, release and coast (the tree rig in ORBIT mode,
 * depth pinned at 0, so the feel is the same). Turning the camera around the tree by Δψ looks the same as turning the plaza by −Δψ,
 * so the plaza's rotation is the negated yaw change. Render-only state, never persisted (invariant A). Pure, no three import; the
 * per-move and per-frame functions mutate in place (no allocation).
 */

/** The turn has no depth: min = max = 0 (a vertical finger motion is never passed in). */
const TURN_BOUNDS: TreeRigBounds = Object.freeze({ minDepth: 0, maxDepth: 0 });

export function createPlazaTurnState(): TreeRigState {
  return createTreeRigState(0);
}

/** One drag move of dxPx CSS px at `zoom` (CSS px per world unit): the ring at cfg.orbitDragRadius follows the finger. */
export function applyPlazaTurnDrag(turn: TreeRigState, dxPx: number, zoom: number, timeMs: number, cfg: TreeRigConfig): void {
  applyTreeDrag(turn, dxPx, 0, zoom, timeMs, TURN_BOUNDS, cfg);
}

/** Ends a turn drag (`timeMs` null: stopped without inertia). Reduced motion never coasts. True when a coast started. */
export function endPlazaTurnDrag(turn: TreeRigState, timeMs: number | null, reducedMotion: boolean): boolean {
  return endTreeDrag(turn, timeMs, TURN_BOUNDS, reducedMotion);
}

/** Advances the coast by dtMs. True while the plaza still turns. */
export function stepPlazaTurn(turn: TreeRigState, dtMs: number, cfg: TreeRigConfig): boolean {
  return stepTreeRig(turn, dtMs, TURN_BOUNDS, cfg);
}

/** The plaza group's rotation about +Y (radians): a drag to the right turns the front of the plaza to the right. */
export function plazaTurnRotationY(turn: TreeRigState): number {
  return DEFAULT_VIEW_YAW_RAD - turn.yawRad;
}

/** The ground the turn may start on: the plaza disc in front of the sky plane (behind it the sky backdrop covers the ground). */
export interface PlazaTurnGround {
  readonly groundY: number;
  readonly groundRadius: number;
  readonly skyPlaneZ: number;
}

/**
 * True when a ray (origin o, direction d) meets the visible plaza ground: it goes down, hits y = groundY inside groundRadius and in
 * front of the sky plane (z ≥ skyPlaneZ). A ray that misses is a sky drag.
 */
export function rayStartsPlazaTurn(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  ground: PlazaTurnGround,
): boolean {
  if (!(dy < 0)) return false;
  const t = (ground.groundY - oy) / dy;
  if (!Number.isFinite(t)) return false;
  const x = ox + dx * t;
  const z = oz + dz * t;
  return z >= ground.skyPlaneZ && Math.hypot(x, z) <= ground.groundRadius;
}
