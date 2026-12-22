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
 * MFW-165 (story 17.30; owner 2026-12-11: "2027 ตั้งเป็นป้ายในหมู่บ้าน"): the "2027" stands in the village as a sign, back on its plinth
 * (MFW-163 had hung it in the sky; the countdown takes the sky now). The sculpture keeps its plaza layout (plinth bottom on groundY,
 * centred on x = z = 0) and the whole sign is scaled by `scale` about that bottom centre, which lands at (x, groundY, z): the back
 * of the plaza, in front of the newest sky zone and behind the plaza focus. x, z and scale are DRAFT (owner reviews from the PR
 * screenshots).
 */
export const NEW_YEAR_SCULPTURE_SIGN = Object.freeze({ x: 0, z: -1.6, scale: 0.6 });

/** Height of the "2027" bars above the bottom of the text, before `scale` (two segments plus one bar thickness). */
export const NEW_YEAR_SCULPTURE_TEXT_HEIGHT = 2 * NEW_YEAR_SCULPTURE.segmentLength + NEW_YEAR_SCULPTURE.thickness;

/**
 * Maps a point of the plaza-layout sculpture (plinth bottom at groundY, centred on x = z = 0) to the world: that bottom centre goes
 * to NEW_YEAR_SCULPTURE_SIGN (x, groundY, z), scaled by its `scale`. Pure, allocates the result.
 */
export function sculptureSignPoint(local: { readonly x: number; readonly y: number; readonly z: number }): {
  x: number;
  y: number;
  z: number;
} {
  const p = NEW_YEAR_SCULPTURE_SIGN;
  const g = NEW_YEAR_PLAZA.groundY;
  return { x: p.x + p.scale * local.x, y: g + p.scale * (local.y - g), z: p.z + p.scale * local.z };
}

/** The sky backdrop: SkyBackdropSpec plus the size of the largest background star. */
export interface NewYearSkyBackdropConfig extends SkyBackdropSpec {
  readonly starRadius: number;
}

/**
 * Gradient and background stars over the streamed sky window. width, topMargin, starSeed and starRadius are DRAFT; the depth offsets
 * are technical (draw order behind the sky plane only). MFW-172: the stars sit just in front of the gradient, behind the hills
 * (NEW_YEAR_NIGHT_SKY) and behind the village at every turn. The gradient's colours are in newYear.night.config.ts.
 */
export const NEW_YEAR_SKY_BACKDROP: NewYearSkyBackdropConfig = Object.freeze({
  width: 24,
  groundY: NEW_YEAR_PLAZA.groundY,
  topMargin: SKY_ROW_PITCH,
  gradientDepthOffset: 1.25,
  starDepthOffset: 1.22,
  starSeed: 2027,
  starRadius: 0.025,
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
