import { FIREWORK_LOOK, LAMP_GLOW_LOOK } from "@/config/gimmicks.config";
import { LOOK_PALETTE } from "@/config/look.config";
import type { MatteMaterialSpec, ScenePartSpec } from "@/config/scene.config";
import type { ConfettiLook } from "@/core/effects/confettiCurves";
import type { GlowLook } from "@/core/effects/gimmickCurves";

/*
 * MFW-149 (story 17.24): the New Year plaza effects — four firework launchpads and the glowing "2027" with confetti. Three-free and
 * React-free. Lengths are world units, times ms. DRAFT (owner reviews from the PR screenshots, docs/follow-ups.md) unless marked
 * technical.
 */

/**
 * The four launchpads in front of the "2027". Angles follow the ringVillage rule: 0° = +Z (toward the camera), position
 * (r·sin a, groundY, r·cos a); index 0 is the leftmost. anglesDeg, radius, padRadius, padHeight: DRAFT. radialSegments and clearance
 * (the minimum planar distance from a villager or lamp base): technical.
 */
export const NEW_YEAR_LAUNCHPADS = Object.freeze({
  anglesDeg: Object.freeze([-65, -25, 25, 65] as const),
  radius: 2.0,
  padRadius: 0.18,
  padHeight: 0.12,
  radialSegments: 12,
  clearance: 0.4,
});

/** The pads' clay: coral. DRAFT colour. */
export const NEW_YEAR_LAUNCHPAD_MATERIAL: MatteMaterialSpec = Object.freeze({
  color: LOOK_PALETTE.flowerCoral,
  roughness: 1,
  metalness: 0,
  flatShading: false,
});

/** One pad: a short cylinder standing on the plaza (technical). */
export const NEW_YEAR_LAUNCHPAD_PART: ScenePartSpec = Object.freeze({
  geometry: Object.freeze({
    kind: "cylinder",
    radiusTop: NEW_YEAR_LAUNCHPADS.padRadius,
    radiusBottom: NEW_YEAR_LAUNCHPADS.padRadius,
    height: NEW_YEAR_LAUNCHPADS.padHeight,
    radialSegments: NEW_YEAR_LAUNCHPADS.radialSegments,
  } as const),
  material: NEW_YEAR_LAUNCHPAD_MATERIAL,
  yOffset: NEW_YEAR_LAUNCHPADS.padHeight / 2,
  yawOffsetRad: 0,
  castShadow: false,
  receiveShadow: false,
});

/** Technical: the lampIndex the one sculpture uses in the glow pool. */
export const NEW_YEAR_SCULPTURE_GLOW_INDEX = 0;

/**
 * The sculpture glow: the clay's emissive, attack → gentle pulse → release. DRAFT; the pulse periods reuse the WCAG-safe lamp flicker
 * periods (two added sines, never above 3 Hz).
 */
export const NEW_YEAR_SCULPTURE_GLOW_LOOK: GlowLook & { readonly color: string } = Object.freeze({
  color: "#FFC93C",
  peakIntensity: 0.8,
  durationMs: 2_400,
  attackMs: LAMP_GLOW_LOOK.attackMs,
  releaseMs: 700,
  flickerDepth: 0.25,
  flickerPeriodAMs: LAMP_GLOW_LOOK.flickerPeriodAMs,
  flickerPeriodBMs: LAMP_GLOW_LOOK.flickerPeriodBMs,
});

/** The confetti over the "2027". DRAFT. Under reduced motion: a static scatter held as long as the firework's static starburst. */
export const NEW_YEAR_CONFETTI_LOOK: ConfettiLook = Object.freeze({
  durationMs: 2_600,
  startStaggerMs: 600,
  dropHeight: 1.6,
  fallDistance: 3.2,
  spreadX: 2.0,
  spreadZ: 0.5,
  pieceSize: 0.12,
  swayAmplitude: 0.12,
  swayPeriodMs: 1_100,
  spinPeriodMs: 900,
  shrinkShare: 0.2,
  reducedMotionHoldMs: FIREWORK_LOOK.reducedMotionHoldMs,
});

/** The confetti colours: the firework palette (DRAFT). */
export const NEW_YEAR_CONFETTI_PALETTE = FIREWORK_LOOK.palette;

/** MFW-166: the invisible ground disc whose empty-ground tap launches a firework (a flat box under the plaza). Technical. */
export const NEW_YEAR_GROUND_TAP = Object.freeze({ thickness: 0.01 });
