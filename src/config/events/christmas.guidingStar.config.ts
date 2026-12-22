import type { LightPresetId } from "@/config/look.config";
import type { GuidingStarPathSpec } from "@/core/effects/guidingStar";
import type { GuidingTrailSpec } from "@/core/effects/guidingTrail";

/*
 * MFW-170 (backlog 16.48): the small gold star that leads the way to an ornament on the Christmas tree. Lengths are world units. Every
 * value is DRAFT art (owner reviews from the MFW-170 screenshots) unless marked technical. The sparkles per tier are
 * CHRISTMAS_GUIDING_STAR_TIERS (performance.config).
 */

export const CHRISTMAS_GUIDING_STAR_PATH: GuidingStarPathSpec = Object.freeze({
  hopMs: 1_100,
  flightMs: 1_500,
  fullYawRad: Math.PI / 2,
  fullDepth: 4,
  frameCapMs: 64, // technical: react-spring's own cap
  holdAt: 0.8, // technical
  clearance: 0.35,
  closeInAt: 0.6,
  hopLeadRad: 0.45,
  flightLeadRad: 0.8,
  maxLeadRad: 0.95,
  hopRise: 0.7,
  flightReach: 1.3,
  viewSide: 0.75,
  viewTop: 0.15,
  viewBottom: 0.55,
  landOut: 0.35,
  landDrop: 0.3,
  popInMs: 260,
  landMs: 260,
  landGrow: 1.35,
  pulse: 0.06,
  pulseMs: 620,
  rockRad: 0.2,
  rockMs: 1_300,
});

export const CHRISTMAS_GUIDING_STAR_TRAIL: GuidingTrailSpec = Object.freeze({
  lifeMs: 750,
  burstLifeMs: 700,
  trailShare: 0.6,
  carry: 0.92,
  scatter: 0.1,
  sink: 0.16,
  burstRadius: 0.85,
  size: 0.22,
  smallest: 0.35,
  twinkles: 1.5,
});

/** The star itself: a rounded five-pointed star with a soft glow. radius is the centre to a point before rounding. */
export const CHRISTMAS_GUIDING_STAR_LOOK = Object.freeze({
  radius: 0.2,
  /** Centre to an inner corner, and the corner rounding, as shares of the radius. */
  inner: 0.5,
  round: 0.16,
  /** Reach of the glow, as a multiple of the radius. */
  glowReach: 3.4,
  core: "#FFF6D6",
  gold: "#FFC94A",
  edge: "#F0A020",
  glow: "#FFB648",
  sparkle: "#FFE9A8",
  /** Shift towards the camera, so no ornament or cone cuts the star while it lands (technical: an orthographic view does not show it). */
  lift: 0.9,
});

export interface GuidingStarPresetLook {
  readonly glow: number;
  /** How much the glow covers what is behind it: 0 only adds light, which hardly shows on the pale day sky. */
  readonly glowCover: number;
}
export const CHRISTMAS_GUIDING_STAR_PRESETS: Readonly<Record<LightPresetId, GuidingStarPresetLook>> = Object.freeze({
  DAY: Object.freeze({ glow: 0.75, glowCover: 0.8 }),
  NIGHT: Object.freeze({ glow: 0.7, glowCover: 0.15 }),
});

/** three.js name of the star's mesh (test selector). */
export const CHRISTMAS_GUIDING_STAR_NAME = "christmas-guiding-star";
