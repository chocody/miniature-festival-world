import type { ConstellationSkyConfig } from "@/core/world/constellationSky";

/*
 * The growing New Year constellation sky (MFW-129, story 17.4, plan L17 §B.1). Lengths are world units. Every value is DRAFT:
 * the owner reviews it from the 17.13 screenshots (open questions 84 / 85). Zone height, row pitch and baseY are multiples
 * of 1/8 and slot u, v are multiples of 1/4096 (dyadic), so every derived Y and the row shift are exact
 * (newYear.sky.config.test.ts SC2).
 * Retuning must keep `constellationSky.projection.test.ts` green. Any change to the slot table or the denominator changes the
 * fingerprint and needs a new `SKY_SLOT_TABLE_VERSION`. FROZEN for the launch (MFW-152): from 28 Dec 2026 real stars are stored on these
 * slots, so v2 stays as it is while New Year is open.
 */

/** Slot table version (part of the fingerprint). v2 = the MFW-178 scatter; v1 (MFW-129) was 8 × 8 staggered rows. DRAFT (lead): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const SKY_SLOT_TABLE_VERSION = "sky-slots-v2";

/** Denominator of the slot quanta (power of two, so u and v are exact). DRAFT (lead): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const SKY_SLOT_UV_DENOMINATOR = 4096;

const pair = (uq: number, vq: number) => Object.freeze([uq, vq]) as readonly [number, number];

/**
 * Star slots of every zone as integer (uq, vq) over SKY_SLOT_UV_DENOMINATOR; slot index = position. DRAFT (MFW-178, owner: small
 * stars all over the sky with uneven gaps; the 8 × 8 rows of v1 read as a grid): the owner reviews it from the MFW-178 screenshots.
 *
 * How it was made (reproducible: SC6 of newYear.sky.config.test.ts makes it again): a Poisson-disc scatter by dart throwing. In world
 * units (x = u·W, y = v·H, W = 13, H = 5.625), mulberry32 seed 2027 draws x in [0.45, W − 0.45], then y in [0.6, 5.34], each rounded
 * to 1/4096 of W or H. A point is kept when it is at least 0.8 from every kept point, where the zones above and below (y ± H) count
 * too, until 56 are kept. Minimum pair distance: 0.8026 inside a zone, 1.0867 across adjacent zones.
 *
 * y stays in [0.6, 5.34] so that the lowest stars clear the hills, and so that a slot keeps SKY_STAR_CLEARANCE from a v1 star of the
 * zone above or below (their y runs from 0.347 to 5.350).
 */
export const SKY_SLOT_TABLE: readonly (readonly [number, number])[] = Object.freeze([
  pair(3908, 2221), pair(890, 1860), pair(1476, 1942), pair(3250, 2663), pair(3560, 2725), pair(842, 2720), pair(2513, 1274), pair(535, 2542),
  pair(2144, 2675), pair(647, 1099), pair(1576, 897), pair(2944, 1865), pair(1718, 2123), pair(2468, 2974), pair(3143, 3583), pair(1049, 803),
  pair(2411, 2123), pair(2512, 462), pair(1839, 2974), pair(2270, 864), pair(2842, 486), pair(545, 3668), pair(3423, 3246), pair(340, 2105),
  pair(308, 3411), pair(2650, 3581), pair(1207, 3855), pair(2003, 2058), pair(1353, 2777), pair(1716, 3654), pair(3638, 561), pair(313, 1223),
  pair(3295, 1695), pair(3871, 952), pair(1745, 1430), pair(2775, 1282), pair(191, 696), pair(1135, 1400), pair(1274, 535), pair(2112, 3647),
  pair(3377, 576), pair(3770, 3412), pair(504, 593), pair(1038, 3167), pair(3697, 1747), pair(1979, 1027), pair(2216, 1615), pair(2803, 2585),
  pair(1117, 2520), pair(1428, 3561), pair(794, 3844), pair(147, 2688), pair(2654, 1893), pair(529, 1699), pair(3083, 699), pair(2989, 2981),
]);

/** Zone width along +x (u). DRAFT (MFW-178, was 6.2): wide enough for the stars to fill a 16:10 desktop view (13.6 wide); a phone pans over it. */
export const SKY_ZONE_WIDTH = 13;

/** Zone height along +y (v); plan 5.6 rounded to 1/8 so world Y stays dyadic. DRAFT (plan 5.6): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const SKY_ZONE_HEIGHT = 5.625;

/** World Y between the bottoms of zone n+1 and zone n; rows tile with no gap. DRAFT (lead): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const SKY_ROW_PITCH = SKY_ZONE_HEIGHT;

/** Bottom edge of the newest zone (5/8). DRAFT, retuned in MFW-135: the newest zone shows just above the sculpture (NCAM4); the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const SKY_BASE_Y = 0.625;

/** Zone rects are centred on this x (the sculpture). DRAFT (plan): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const SKY_CENTER_X = 0;

/** z of the sky plane. DRAFT placeholder (lead; 17.10 retunes it so the plane sits behind the sculpture): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const SKY_PLANE_Z = -4;

/** Most zones the sky can grow to. DRAFT (plan B.1): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const SKY_MAX_ZONES = 300;

/** Hit radius of one star (≥ 22 / 72, ≤ half the minimum slot spacing). DRAFT (lead): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const SKY_STAR_HIT_RADIUS = 0.3125;

/**
 * A slot nearer than this to a star of its zone is not free (freeSkySlots), so two touch targets never overlap: a touch target on a 360 px
 * wide phone seen from NEW_YEAR_SKY_CAMERA_ELEVATION_DEG is 44 / (72 · cos 20°) = 0.6504 high. Technical.
 */
export const SKY_STAR_CLEARANCE = 0.66;

/** View-plane rectangle (world units) the framed zoom keeps visible; one zone tall, width binds on both phones. DRAFT (plan width 5.0; height lead): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const NEW_YEAR_SKY_FRAME_VIEW_SIZE = Object.freeze({ width: 5, height: SKY_ZONE_HEIGHT });

/** Orthographic camera pitch above the horizontal, degrees (same as the Christmas rig 17.12 reuses). DRAFT (lead): the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const NEW_YEAR_SKY_CAMERA_ELEVATION_DEG = 20;

/** The one New Year sky, built from the constants above. DRAFT: the owner reviews it from the 17.13 screenshots (open questions 84 / 85). */
export const NEW_YEAR_SKY: ConstellationSkyConfig = Object.freeze({
  slotTableVersion: SKY_SLOT_TABLE_VERSION,
  slotUvDenominator: SKY_SLOT_UV_DENOMINATOR,
  slotTable: SKY_SLOT_TABLE,
  zoneWidth: SKY_ZONE_WIDTH,
  zoneHeight: SKY_ZONE_HEIGHT,
  rowPitch: SKY_ROW_PITCH,
  baseY: SKY_BASE_Y,
  centerX: SKY_CENTER_X,
  planeZ: SKY_PLANE_Z,
  maxZones: SKY_MAX_ZONES,
  starClearance: SKY_STAR_CLEARANCE,
});
