import type { CylindricalTierGeometry } from "@/core/coordinates/CylindricalCoord";
import { tierShape, tiersOfBand, treeTierGeometry, type GrowingTreeConfig, type TreeSlotRowTemplate } from "./growingTree";

/*
 * MFW-169 (backlog 16.47): where the fairy lights hang on the growing tree. Pure and three-free; derived at render time from the tier
 * shapes and the band count, never persisted (invariants A, B). Not exported from the `@/core/world` barrel.
 */

export interface TreeGarlandSpec {
  /** World height of the pins above the tier base. */
  readonly pinHeight: number;
  /** Drop of the wire halfway between two pins. */
  readonly sag: number;
  /** Radial distance from the cone surface. */
  readonly surfaceOffset: number;
}

export interface TreeLightDensity {
  /** Bulbs between two pins. */
  readonly bulbsPerSwag: number;
  /** Straight wire pieces between two pins. */
  readonly wireSegmentsPerSwag: number;
}

export interface MutablePoint {
  x: number;
  y: number;
  z: number;
}

/** One garland: the tier it follows and its pins (one per slot of the tier's lowest ornament row, at the same angles). */
export interface TreeGarland {
  readonly tierId: number;
  readonly tier: CylindricalTierGeometry;
  readonly swags: number;
  readonly angleOffsetRad: number;
}

const DEG_TO_RAD = Math.PI / 180;
const FULL_TURN = 2 * Math.PI;

function lowestRow(tree: GrowingTreeConfig, t: number): TreeSlotRowTemplate {
  const { rows } = tierShape(tree, t);
  return rows[rows.length - 1];
}

/** One garland per tier of `bands` in a tree of n bands, in ascending tierId. */
export function treeGarlands(tree: GrowingTreeConfig, bands: readonly number[], n: number): readonly TreeGarland[] {
  return bands
    .flatMap((b) => tiersOfBand(tree, b))
    .sort((a, b) => a - b)
    .map((tierId) => {
      const row = lowestRow(tree, tierId);
      return { tierId, tier: treeTierGeometry(tree, tierId, n), swags: row.count, angleOffsetRad: row.angleOffsetDeg * DEG_TO_RAD };
    });
}

/** Pins of the largest window of `bandCap` bands (the crown band next to skirt bands, or skirt bands only). */
export function maxTreeSwags(tree: GrowingTreeConfig, bandCap: number): number {
  const crown = tree.crownTiers.reduce((sum, _, t) => sum + lowestRow(tree, t).count, 0);
  const skirt = tree.skirtTier.rows[tree.skirtTier.rows.length - 1].count * tree.skirtTiersPerBand;
  return Math.max(crown, skirt) + (bandCap - 1) * skirt;
}

/**
 * A point of the garland at `s` pins from its first pin (s = 0.5: halfway to the second). The wire is a smooth wave (no kink at a pin)
 * on the cone surface; below the rim it hangs straight down at the rim radius. Angle 0 = +Z (the CylindricalCoord convention).
 * Allocates nothing.
 */
export function garlandPointInto(g: TreeGarland, s: number, spec: TreeGarlandSpec, out: MutablePoint): void {
  const u = s - Math.floor(s);
  const above = spec.pinHeight - (spec.sag * (1 - Math.cos(FULL_TURN * u))) / 2;
  const h = Math.max(above, 0) / g.tier.height;
  const r = g.tier.bottomRadius + (g.tier.topRadius - g.tier.bottomRadius) * h + spec.surfaceOffset;
  const a = g.angleOffsetRad + (s * FULL_TURN) / g.swags;
  out.x = r * Math.sin(a);
  out.y = g.tier.baseY + above;
  out.z = r * Math.cos(a);
}

/** Bulb k of a garland sits at this `s`: evenly spaced and never on a pin (an ornament hangs there). */
export function garlandBulbPosition(k: number, bulbsPerSwag: number): number {
  return (k + 1 / 2) / bulbsPerSwag;
}
