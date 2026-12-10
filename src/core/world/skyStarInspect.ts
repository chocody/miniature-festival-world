import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import type { ConstellationSkyConfig } from "./constellationSky";
import { skyZoneRect } from "./constellationSky";
import type { SkyStarPlan } from "./skyStars";

/*
 * MFW-145 (backlog 17.20): the star tap pick. Pure and three-free; not exported from the `@/core/world` barrel. A star's world
 * position is derived from its stored PLANAR_ZONE coord and the zone count (skyCoordToWorld's formula, invariants A, B), never
 * kept. The tap point is a world point on the sky plane; the nearest drawn star within the hit radius wins.
 */

export interface SkyTapPoint {
  readonly x: number;
  readonly y: number;
}

/** Axis-aligned rectangle on the sky plane (centre x, y, z = planeZ; full width and height). */
export interface SkyStarTapRect {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
}

/** The rectangle around the given zones grown by `margin` on every side; null when `zones` is empty. Throws RangeError as skyZoneRect does. */
export function skyStarTapRect(
  sky: ConstellationSkyConfig,
  zoneCount: number,
  zones: readonly number[],
  margin: number,
): SkyStarTapRect | null {
  if (zones.length === 0) return null;
  let lo = zones[0];
  let hi = zones[0];
  for (const z of zones) {
    if (z < lo) lo = z;
    if (z > hi) hi = z;
  }
  const bottom = skyZoneRect(sky, hi, zoneCount).origin.y - margin;
  const top = skyZoneRect(sky, lo, zoneCount).origin.y + sky.zoneHeight + margin;
  return { x: sky.centerX, y: (bottom + top) / 2, z: sky.planeZ, width: sky.zoneWidth + 2 * margin, height: top - bottom };
}

/** The id of the drawn star nearest to `point` (x, y) within `hitRadius`, else null. Never throws; allocates nothing. */
export function resolveSkyStarTap(
  sky: ConstellationSkyConfig,
  zoneCount: number,
  plan: SkyStarPlan,
  point: SkyTapPoint,
  hitRadius: number,
): string | null {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || plan.total === 0) return null;
  const left = sky.centerX - sky.zoneWidth / 2;
  let bestId: string | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (let d = 0; d < STAR_DESIGN_IDS.length; d++) {
    const list = plan.byDesign[STAR_DESIGN_IDS[d]];
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const dx = left + s.coord.u * sky.zoneWidth - point.x;
      const dy = sky.baseY + (zoneCount - s.zoneId) * sky.rowPitch + s.coord.v * sky.zoneHeight - point.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) {
        bestD = d2;
        bestId = s.id;
      }
    }
  }
  return bestD <= hitRadius * hitRadius ? bestId : null;
}
