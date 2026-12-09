import type { InstanceTransform } from "./riverEnvironment";

/*
 * MFW-114: the foliage instance types and the sway shear, moved out of riversideFoliage.ts (which re-exports them) so the effect
 * layer and the Christmas plaza reach them without the river modules. Three-free. Not in the @/core/world barrel.
 */

/** Render-time only (never persisted, invariant A). */
export interface FoliageInstance extends InstanceTransform {
  readonly swayPivotY: number; // world y where the sway shear is zero (the owner's base)
  readonly swayPhaseRad: number; // shared by every clump of one owner, so a tree leans as one piece
}
/** Which tappable object a foliage instance belongs to (MFW-60 tap reactions): layout index of the tree, bush or plant. */
export interface FoliageOwnerRef {
  readonly kind: "tree" | "bush" | "reed";
  readonly index: number;
}
/** Sway look per part (config: RIVER_FOLIAGE_SWAY). Horizontal shear = displacement per unit height above swayPivotY. */
export interface FoliageSwayParams {
  readonly shear: number; // finite ≥ 0
  readonly periodMs: number; // finite > 0
  readonly windDirX: number; // (windDirX, windDirZ) is a unit vector
  readonly windDirZ: number;
}

const FULL_TURN = 2 * Math.PI;

/** Horizontal shear at `timeMs`: shear · sin(2π·t / period + phase). Pure, allocation-free, never throws (runs per frame). */
export function foliageSwayShearAt(
  timeMs: number,
  phaseRad: number,
  sway: Pick<FoliageSwayParams, "shear" | "periodMs">,
): number {
  return sway.shear * Math.sin((FULL_TURN * timeMs) / sway.periodMs + phaseRad);
}
