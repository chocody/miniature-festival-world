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

/**
 * MFW-163 (story 17.28; owner 2026-12-10: "ขยับไปไว้เป็นฉากตรงท้องฟ้า"): the "2027" hangs in the sky as the backdrop, not on the
 * plaza. The bars keep their plaza layout (bottom of the text at plinth height above groundY) and the whole sculpture is scaled by
 * `scale` about its bottom centre, which lands at (x, bottomY, z). z sits between the background stars (SKY_PLANE_Z − starDepthOffset)
 * and the gradient (SKY_PLANE_Z − gradientDepthOffset), so the wish stars and their taps stay in front. No plinth in the sky.
 * x, bottomY and scale are DRAFT (owner reviews from the PR screenshots); z is technical (draw order).
 */
export const NEW_YEAR_SCULPTURE_SKY = Object.freeze({ x: 0, bottomY: 1.5, z: -4.75, scale: 1.1 });

/** Height of the "2027" bars above the bottom of the text, before `scale` (two segments plus one bar thickness). */
export const NEW_YEAR_SCULPTURE_TEXT_HEIGHT = 2 * NEW_YEAR_SCULPTURE.segmentLength + NEW_YEAR_SCULPTURE.thickness;

/**
 * Maps a point of the plaza-layout sculpture (text bottom at groundY + plinth height, centred on x = z = 0) to the world: the
 * text bottom centre goes to NEW_YEAR_SCULPTURE_SKY (x, bottomY, z), scaled by its `scale`. Pure, allocates the result.
 */
export function sculptureSkyPoint(local: { readonly x: number; readonly y: number; readonly z: number }): {
  x: number;
  y: number;
  z: number;
} {
  const p = NEW_YEAR_SCULPTURE_SKY;
  const textBottomY = NEW_YEAR_PLAZA.groundY + NEW_YEAR_SCULPTURE.plinth.height;
  return { x: p.x + p.scale * local.x, y: p.bottomY + p.scale * (local.y - textBottomY), z: p.z + p.scale * local.z };
}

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
  gradientDepthOffset: 1.25,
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
