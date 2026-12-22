import { NEW_YEAR_NIGHT_SKY } from "./newYear.night.config";
import { NEW_YEAR_SKY_BACKDROP } from "./newYear.scene.config";

/*
 * MFW-176 (backlog 17.36): the shooting star of the New Year shared world. A tap on it opens someone's public wish. Everything here is
 * DRAFT (the owner reviews from the screenshots) unless marked technical. Lengths are CSS px: the star crosses the screen, not the world.
 */

/** When it comes. Rare enough to feel special; a visitor who stays a minute or two sees one. */
export const NEW_YEAR_SHOOTING_STAR_TIMING = Object.freeze({
  /** The first one after the world opens. */
  firstMs: Object.freeze({ min: 15_000, max: 30_000 }),
  /** From one crossing to the next. */
  gapMs: Object.freeze({ min: 45_000, max: 80_000 }),
  /** The least time after a popup, the show, a send or a hidden tab. Longer than the greeting a replay ends with (unit test). */
  settleMs: 15_000,
  /** Technical: a timer this late (a sleeping device) starts nothing; the wait begins again. */
  lateMs: 2_000,
});

/** Where it goes: a shallow way down through a free part of the sky. */
export const NEW_YEAR_SHOOTING_STAR_PATH = Object.freeze({
  /** Free room around the way: screen edges, panel, navigator, buttons, digits and hills. */
  margin: 16,
  length: Object.freeze({ min: 150, max: 680 }),
  /** The longest way as a share of the screen width. */
  widthShare: 0.72,
  /** Below the horizontal. */
  angleDeg: Object.freeze({ min: 8, max: 26 }),
  /** How far the way bulges up, as a share of its length: it starts flat and ends steeper. */
  bow: 0.05,
  /** Technical: ways tried, from long to short, and the points checked on each. */
  tries: 2_000,
  samples: 12,
});

/** The crossing itself. */
export const NEW_YEAR_SHOOTING_STAR_MOTION = Object.freeze({
  crossMs: 1_900,
  /** The tail covers the way of the last `tailMs`. */
  tailMs: 620,
  /** Shares of the crossing in which it lights up and burns out. */
  fadeIn: 0.12,
  fadeOut: 0.3,
  /** A gate closed (a popup, the show): it goes this fast. */
  dismissMs: 200,
  /** Tapped: the tail runs into the head, which grows by `caughtScale` and waits there for the wish, then fades. */
  catchMs: 260,
  caughtScale: 1.5,
});

/** Touch target: this far around the head and around the last `trailMs` of its way (a finger comes late). */
export const NEW_YEAR_SHOOTING_STAR_TAP = Object.freeze({ radius: 48, trailMs: 280 });

export const NEW_YEAR_SHOOTING_STAR_LOOK = Object.freeze({
  /** White-hot core, warm glow, and a tail that cools into the night. */
  core: "#FFFFFF",
  halo: "#FFD68A",
  tail: "#A9C8FF",
  opacity: 1,
  /** The head from the inside out, each ring fading into the next: `glow` is the share of the halo colour. */
  rings: Object.freeze([
    Object.freeze({ radius: 3.4, alpha: 0.85, glow: 0.35 }),
    Object.freeze({ radius: 7.5, alpha: 0.26, glow: 1 }),
    Object.freeze({ radius: 18, alpha: 0, glow: 1 }),
  ]),
  /** Half width of the tail at the head. */
  tailHalfWidth: 3.6,
  tailAlpha: 0.95,
  /** How fast the tail fades along its length (exponent). */
  tailFade: 1.6,
  /** These lengths are for a view whose shorter side is `sizeAt`; a larger one gets a larger star, up to `sizeMax` times. */
  sizeAt: 640,
  sizeMax: 1.5,
});

/** World Y of the highest hill crest: above the plaza view it only crosses the sky over it. */
export const NEW_YEAR_SHOOTING_STAR_FLOOR_Y =
  NEW_YEAR_SKY_BACKDROP.groundY + Math.max(...NEW_YEAR_NIGHT_SKY.hills.map((h) => h.base + h.amplitude + h.ripple));

/** Object name (e2e probe). */
export const NEW_YEAR_SHOOTING_STAR_NAME = "new-year-shooting-star";
