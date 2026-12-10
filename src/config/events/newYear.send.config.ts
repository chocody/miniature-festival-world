import { MIN_TOUCH_TARGET_PX } from "@/config/customizer.config";
import { SKY_STAR_HIT_RADIUS } from "./newYear.sky.config";

/*
 * MFW-141 (story 17.16): send mode on the New Year sky — the ghost slot, the tap that moves it and the upward flick that sends the
 * star. Three-free and React-free. DRAFT values are reviewed by the owner (open questions 87 / 88, docs/follow-ups.md); technical
 * values are marked as such.
 */

export interface FlickConfig {
  /** Shortest straight-line gesture (client CSS px) that can count as a flick. */
  readonly minDistancePx: number;
  /** Slowest whole-gesture average speed (CSS px per ms) that counts as a flick. */
  readonly minSpeedPxPerMs: number;
  /** Largest angle (degrees) between the gesture and straight up; inclusive. */
  readonly maxAngleFromVerticalDeg: number;
}

/**
 * The upward flick that sends the star.
 * - minDistancePx: DRAFT — one touch target (MIN_TOUCH_TARGET_PX, 44 px); the spec is silent.
 * - minSpeedPxPerMs: DRAFT — 0.3 px/ms, the Hammer.js Swipe default `velocity`; the spec is silent.
 * - maxAngleFromVerticalDeg: 35, from the ticket's acceptance criterion (±35° of vertical).
 */
export const NEW_YEAR_FLICK: FlickConfig = Object.freeze({
  minDistancePx: MIN_TOUCH_TARGET_PX,
  minSpeedPxPerMs: 0.3,
  maxAngleFromVerticalDeg: 35,
});

/** World slack of a tap just past the open zone's edge (the star hit radius). Technical. */
export const SKY_SEND_TAP_TOLERANCE = SKY_STAR_HIT_RADIUS;

/** Object name of the send ghost mesh (e2e / tests). Technical. */
export const NEW_YEAR_SEND_GHOST_NAME = "new-year-send-ghost";

/** userData key of the send ghost mesh: the skyGhostKey of the shown ghost, "" when hidden. Technical. */
export const SEND_GHOST_USERDATA_KEY = "sendGhost";
