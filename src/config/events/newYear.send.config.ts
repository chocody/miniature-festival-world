import { MIN_TOUCH_TARGET_PX } from "@/config/customizer.config";
import type { SkySendHudRect } from "@/core/world/skySend";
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

/**
 * MFW-178: the default spot. DRAFT.
 * - spread: of the free slots, those with at least this share of the best distance to the other stars may be picked.
 * - margins: how far inside the sides of the view the spot should lie (world units), the wished one first.
 */
export const SKY_SEND_DEFAULT_SPOT = Object.freeze({ spread: 0.7, margins: Object.freeze([1, 0.4]) });

/** From this width (CSS px, Tailwind lg) the countdown is one row and the send panel sits top right. Technical. */
export const SKY_SEND_WIDE_FROM_PX = 1024;

/** The parts of the view the countdown digits and the send panel cover (measured in the send step). Technical. */
export const SKY_SEND_HUD: Readonly<Record<"stacked" | "wide", readonly SkySendHudRect[]>> = Object.freeze({
  stacked: Object.freeze([Object.freeze({ left: 0.22, right: 0.78, bottom: 0.33 })]),
  wide: Object.freeze([Object.freeze({ left: 0.3, right: 0.7, bottom: 0.26 }), Object.freeze({ left: 0.7, right: 1, bottom: 0.2 })]),
});

/** Object name of the send ghost mesh (e2e / tests). Technical. */
export const NEW_YEAR_SEND_GHOST_NAME = "new-year-send-ghost";

/** userData key of the send ghost mesh: the skyGhostKey of the shown ghost, "" when hidden. Technical. */
export const SEND_GHOST_USERDATA_KEY = "sendGhost";
