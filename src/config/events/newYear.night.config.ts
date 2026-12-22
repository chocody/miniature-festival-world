import type { NightHill, NightSkySpec } from "@/core/world/nightSky";
import type { RenderTier } from "@/config/performance.config";
import type { SkyStarSpread } from "@/core/world/skyBackdrop";
import { NEW_YEAR_PALETTE } from "./newYear.look.config";
import { NEW_YEAR_SKY_BACKDROP } from "./newYear.scene.config";

/*
 * MFW-172 (story 17-35, owner-approved design A): the night backdrop (sky gradient, horizon glow, two layers of low hills), the light
 * pools under the lamps and the lit "2027" sign. Three-free and React-free. Lengths are world units, colours are the drawn colours
 * (unlit, not tone-mapped). Every value is DRAFT (owner reviews from the PR screenshots) unless marked technical.
 */

/**
 * The hill ridges, back to front. Crest height = base + amplitude × (½ + ½ sin(x·frequency + phase)) + ripple × sin(x·rippleFrequency +
 * 2·phase). The near foot has the ground's drawn colour (NNC3), so the hills grow out of the ground. depthOffset is technical: behind
 * the turning village, in front of the small stars.
 */
const HILLS: readonly NightHill[] = Object.freeze([
  Object.freeze({
    depthOffset: 1.2,
    base: 0.38,
    amplitude: 0.3,
    ripple: 0.09,
    frequency: 0.42,
    rippleFrequency: 1.06,
    phase: 1.2,
    crest: "#514B86",
    foot: "#4A4C86",
  }),
  Object.freeze({
    depthOffset: 1.15,
    base: 0.1,
    amplitude: 0.26,
    ripple: 0.07,
    frequency: 0.42,
    rippleFrequency: 1.06,
    phase: 3.7,
    crest: "#363E73",
    foot: NEW_YEAR_PALETTE.groundDrawn,
  }),
]);

export const NEW_YEAR_NIGHT_SKY: NightSkySpec = Object.freeze({
  /** Colour by world height at the gradient plane, bottom to top; above the last stop the sky keeps its colour. */
  stops: Object.freeze([
    Object.freeze({ y: 0, color: "#62568F" }),
    Object.freeze({ y: 1, color: "#54508A" }),
    Object.freeze({ y: 2.75, color: "#2C326E" }),
    Object.freeze({ y: 7.25, color: "#0A123C" }),
  ]),
  /** The rose-gold light behind the hills: an ellipse about (0, y), fading as (1 − d)^exponent. */
  glow: Object.freeze({ color: "#F0A98C", y: 0.2, strength: 0.62, radiusX: 9, radiusY: 1.75, exponent: 1.5 }),
  hills: HILLS,
});

/**
 * Mesh rows of the sky (technical): the glow band has `skyColumns` columns (performance.config), the plain sky above it one.
 * columnBias > 1 puts the columns of the glow and the hills closer together in the middle, where a phone looks.
 */
export const NEW_YEAR_NIGHT_SKY_GRID = Object.freeze({
  columnBias: 1.4,
  glow: Object.freeze([0, 0.5, 0.85, 1.25, 1.95]),
  above: Object.freeze([1.95, 2.75, 4.2, 5.7, 7.25]),
});

/**
 * The small background stars: thin triangles of 1–2 px over the whole backdrop, denser in the middle where a phone looks
 * (SkyStarSpread). minScale..maxScale: size range of the shared star geometry; most are small. LOW has no antialiasing, so a star
 * narrower than a pixel would vanish: its small stars are larger.
 */
const PHONE_STARS: SkyStarSpread = Object.freeze({
  seed: NEW_YEAR_SKY_BACKDROP.starSeed,
  edgeStretch: 0.75,
  minScale: 0.5,
  maxScale: 1,
  sizeBias: 2,
});
export const NEW_YEAR_SMALL_STARS: Readonly<Record<RenderTier, SkyStarSpread>> = Object.freeze({
  HIGH: Object.freeze({ ...PHONE_STARS, edgeStretch: 0.5 }),
  MEDIUM: PHONE_STARS,
  LOW: Object.freeze({ ...PHONE_STARS, minScale: 0.75 }),
});

/** The warm light on the ground under each lamp (radius × lamp scale), and in front of the sign while it is lit. */
export const NEW_YEAR_LAMP_POOL = Object.freeze({
  color: "#FFC07A",
  opacity: 0.5,
  radius: 0.68,
  falloffExponent: 1.5,
  /** Technical: above the ground, below the tapped lamp's light. */
  liftY: 0.004,
  sign: Object.freeze({ radiusX: 1.9, radiusZ: 0.85, offsetZ: 0.35 }),
});

/** The "2027" at rest: dim before midnight, lit from midnight until the greeting ends (added under the tap glow). */
export const NEW_YEAR_SIGN_LIGHT = Object.freeze({ dimIntensity: 0, litIntensity: 0.85, fadeMs: 900 });
