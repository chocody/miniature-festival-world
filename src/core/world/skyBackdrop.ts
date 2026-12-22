import { ZONE_ID_MIN } from "@/config/world.config";
import { skyZoneRect, type ConstellationSkyConfig } from "./constellationSky";

/*
 * MFW-135 (story 17.10): the New Year sky backdrop placed by the 17.4 model — one gradient quad strip and one background-star
 * InstancedMesh over the streamed zone window. Pure and three-free; not in the `@/core/world` barrel. Every function allocates:
 * call on a layout or tier change only, never per frame.
 */

export interface SkyBackdropSpec {
  readonly width: number; // world width of the gradient, centred on sky.centerX
  readonly groundY: number; // gradient bottom
  readonly topMargin: number; // gradient top above the oldest zone in the window
  readonly gradientDepthOffset: number; // gradient z = planeZ − this (behind the sky plane)
  readonly starDepthOffset: number; // star z = planeZ − this
  readonly starSeed: number; // zone n uses seed starSeed + n
}

export interface SkyBackdropLayout {
  readonly zoneCount: number;
  readonly firstZone: number;
  readonly lastZone: number;
  readonly left: number;
  readonly right: number;
  readonly bottomY: number;
  readonly topY: number;
  readonly gradientZ: number;
  readonly starZ: number;
}

/** Zone count the sky renders: null, non-finite or below ZONE_ID_MIN → ZONE_ID_MIN; otherwise min(floor(x), maxZones). */
export function skyRenderZoneCount(sky: ConstellationSkyConfig, zoneCount: number | null): number {
  if (zoneCount === null || !Number.isFinite(zoneCount) || zoneCount < ZONE_ID_MIN) return ZONE_ID_MIN;
  return Math.min(Math.floor(zoneCount), sky.maxZones);
}

/**
 * Backdrop rectangle of the window [focus − radius, focus + radius] ∩ [1, N]. Frozen. Throws RangeError for a bad N (through
 * skyZoneRect), a focus that is not an integer in [1, N], or a radius that is not an integer ≥ 0.
 */
export function skyBackdropLayout(
  sky: ConstellationSkyConfig,
  spec: SkyBackdropSpec,
  zoneCount: number,
  focusZone: number,
  radius: number,
): SkyBackdropLayout {
  if (!Number.isInteger(radius) || radius < 0) throw new RangeError(`window radius must be an integer >= 0: ${radius}`);
  const first = Math.max(ZONE_ID_MIN, focusZone - radius);
  const oldest = skyZoneRect(sky, first, zoneCount); // validates N
  if (!Number.isInteger(focusZone) || focusZone < ZONE_ID_MIN || focusZone > ZONE_ID_MIN + zoneCount - 1) {
    throw new RangeError(`focus zone ${focusZone} is not in a ${zoneCount}-zone sky`);
  }
  const last = Math.min(ZONE_ID_MIN + zoneCount - 1, focusZone + radius);
  return Object.freeze({
    zoneCount,
    firstZone: first,
    lastZone: last,
    left: sky.centerX - spec.width / 2,
    right: sky.centerX + spec.width / 2,
    bottomY: spec.groundY,
    topY: oldest.origin.y + sky.zoneHeight + spec.topMargin,
    gradientZ: sky.planeZ - spec.gradientDepthOffset,
    starZ: sky.planeZ - spec.starDepthOffset,
  });
}

/** mulberry32 generator seeded with `seed`: each call returns the next value in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `count` frozen [u, v] pairs (u drawn first) from mulberry32(seed); a smaller count is a prefix of a larger one. Throws RangeError
 * for a count that is not an integer ≥ 0.
 */
export function backgroundStarUvs(seed: number, count: number): readonly (readonly [number, number])[] {
  if (!Number.isInteger(count) || count < 0) throw new RangeError(`star count must be an integer >= 0: ${count}`);
  const rng = mulberry32(seed);
  const out: (readonly [number, number])[] = [];
  for (let i = 0; i < count; i++) {
    const u = rng();
    const v = rng();
    out.push(Object.freeze([u, v] as const));
  }
  return Object.freeze(out);
}

/** How the background stars spread (MFW-172). */
export interface SkyStarSpread {
  /** Zone n uses seed + n for the places and seed - n for the sizes. */
  readonly seed: number;
  /** |x| = half width * (edge * s^3 + (1 - edge) * s), s uniform: above 0 the middle of the sky is denser (by 1 / (1 - edge)). */
  readonly edgeStretch: number;
  readonly minScale: number;
  readonly maxScale: number;
  /** Size = min + (max - min) * s^sizeBias: above 1 most stars are small. */
  readonly sizeBias: number;
}

/** Numbers per star in skyBackdropStars: x, y, z, scale. */
export const SKY_STAR_ITEM_SIZE = 4;

/**
 * Background stars of every zone in the window as (x, y, z, scale), over the whole backdrop width at z = layout.starZ. When the window
 * reaches zone 1 and has fewer than `maxRows` rows, one more row fills the empty sky above it. Allocates: call on a layout or tier
 * change only.
 */
export function skyBackdropStars(
  sky: ConstellationSkyConfig,
  layout: SkyBackdropLayout,
  spread: SkyStarSpread,
  starsPerZone: number,
  maxRows: number,
): Float64Array {
  const zones = layout.lastZone - layout.firstZone + 1;
  const above = layout.firstZone === ZONE_ID_MIN && zones < maxRows ? 1 : 0;
  const out = new Float64Array((zones + above) * starsPerZone * SKY_STAR_ITEM_SIZE);
  const half = (layout.right - layout.left) / 2;
  const centre = (layout.right + layout.left) / 2;
  let k = 0;
  for (let n = layout.firstZone - above; n <= layout.lastZone; n++) {
    const bottom =
      n < ZONE_ID_MIN
        ? skyZoneRect(sky, ZONE_ID_MIN, layout.zoneCount).origin.y + sky.zoneHeight
        : skyZoneRect(sky, n, layout.zoneCount).origin.y;
    const places = backgroundStarUvs(spread.seed + n, starsPerZone);
    const sizes = backgroundStarUvs(spread.seed - n, starsPerZone);
    for (let i = 0; i < starsPerZone; i++) {
      const s = 2 * places[i][0] - 1;
      out[k++] = centre + half * (spread.edgeStretch * s ** 3 + (1 - spread.edgeStretch) * s);
      out[k++] = bottom + places[i][1] * sky.zoneHeight;
      out[k++] = layout.starZ;
      out[k++] = spread.minScale + (spread.maxScale - spread.minScale) * sizes[i][0] ** spread.sizeBias;
    }
  }
  return out;
}
