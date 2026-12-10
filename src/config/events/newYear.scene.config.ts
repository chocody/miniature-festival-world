import type { SkyBackdropSpec } from "@/core/world/skyBackdrop";
import { NEW_YEAR_PLAZA } from "./newYear.look.config";
import { NEW_YEAR_SKY_FRAME_VIEW_SIZE, SKY_ROW_PITCH } from "./newYear.sky.config";

/*
 * MFW-135 (story 17.10): the New Year scene shell — the clay "2027" sculpture, the sky backdrop, the shell view and the hero anchor.
 * Lengths are world units. DRAFT (owner reviews from the PR screenshots, docs/follow-ups.md) unless marked technical.
 */

/**
 * The procedural clay "2027": seven-segment rounded bars (segmentLength × thickness × depth) on a plinth `margin` wider than the
 * text on each side. DRAFT shape.
 */
export const NEW_YEAR_SCULPTURE = Object.freeze({
  text: "2027",
  segmentLength: 0.6,
  thickness: 0.2,
  depth: 0.3,
  cornerRadius: 0.08,
  digitGap: 0.25,
  plinth: Object.freeze({ margin: 0.25, height: 0.4, depth: 0.8, cornerRadius: 0.08 }),
});

/** The sky backdrop: SkyBackdropSpec plus the star size and the height of the gradient's middle row above groundY. */
export interface NewYearSkyBackdropConfig extends SkyBackdropSpec {
  readonly starRadius: number;
  readonly gradientMidHeight: number;
}

/**
 * Gradient and background stars over the streamed sky window. width, topMargin, starSeed, starRadius and gradientMidHeight are
 * DRAFT; the depth offsets are technical (draw order behind the sky plane only).
 */
export const NEW_YEAR_SKY_BACKDROP: NewYearSkyBackdropConfig = Object.freeze({
  width: 24,
  groundY: NEW_YEAR_PLAZA.groundY,
  topMargin: SKY_ROW_PITCH,
  gradientDepthOffset: 0.5,
  starDepthOffset: 0.25,
  starSeed: 2027,
  starRadius: 0.05,
  gradientMidHeight: 3,
});

/**
 * The shell view (every mode but CUSTOMIZE): the camera target, its distance and the view-plane rectangle the framed zoom keeps
 * visible (width = the 17.4 sky width, so the phone star scale is kept; height fits the plaza ring, the sculpture and the newest zone).
 */
export const NEW_YEAR_SHELL_VIEW = Object.freeze({
  target: Object.freeze([0, 3.4, 0] as const),
  cameraDistance: 12,
  frameViewSize: Object.freeze({ width: NEW_YEAR_SKY_FRAME_VIEW_SIZE.width, height: 8.5 }),
});

/** Where the customizer hero sits: above and in front of the "2027" (NS2 proves they never touch). */
export const NEW_YEAR_HERO_ANCHOR = Object.freeze([0, 3.2, 2] as const);
