import type { LightPresetId } from "@/config/look.config";
import type { OverviewPullSpec, TreeOverviewSpec } from "@/core/camera/treeOverview";

/*
 * MFW-173 (backlog 16.49): the overview of the Christmas tree: pull back to the whole tree and its village, tap a spot to dive in. Lengths
 * are world units. Every value is DRAFT (owner reviews from the MFW-173 screenshots) unless marked technical. The render cost per tier is
 * CHRISTMAS_OVERVIEW_TIERS (performance.config).
 */

export const CHRISTMAS_OVERVIEW: TreeOverviewSpec = Object.freeze({
  /** The village up to its outermost houses. */
  villageRadius: 10,
  /** Ground to star. The camera stops pulling back here (a tree of 9 bands is 40.1): a taller tree shows a part, and a drag travels. */
  maxTreeHeight: 41,
  /** Free screen edge around the picture, CSS px. */
  marginPx: 16,
  /** Never closer than this share of the framed zoom, so the overview is always further out than the furthest ordinary zoom. */
  maxZoomShare: 0.6,
});

/**
 * How far a pinch goes on past the closest-out zoom before it opens the overview (0.72 = the fingers come together by another 28 %), and
 * how far fingers spread in the overview to go back.
 */
export const CHRISTMAS_OVERVIEW_PULL: OverviewPullSpec = Object.freeze({ enter: 0.72, leave: 1.25 });
/** Wheel events closer together than this are one turn of the wheel. Technical. */
export const CHRISTMAS_OVERVIEW_WHEEL_GAP_MS = 300;

/** A horizontal drag in the overview moves a point this far from the trunk under the finger (the plaza's edge, not the thin tree). */
export const CHRISTMAS_OVERVIEW_TURN_RADIUS = 5;

/** A tap this close to the tree still counts as on it, CSS px (the crown is thin in the overview). */
export const CHRISTMAS_OVERVIEW_TAP_SLOP_PX = 22;

/** Bands drawn on each side of the band in the middle of the overview. Technical: covers a screen that shows maxTreeHeight. */
export const CHRISTMAS_OVERVIEW_BAND_RADIUS = 6;

/** The far plane while the overview shows: the snow behind a tall tree is further away than the ordinary one. Technical. */
export const CHRISTMAS_OVERVIEW_CAMERA_FAR = 80;

/**
 * Share of the way out from which the plain bands are drawn, and the lights' wire (then about a pixel wide) is not: never both, so the
 * scene stays inside its budget. Nearer than this the streamed bands fill the screen. Technical.
 */
export const CHRISTMAS_OVERVIEW_FAR_AT = 0.2;

/** This device's own ornaments in the overview. Sizes are CSS px, so they do not shrink with the tree. */
export const CHRISTMAS_OWN_POINT_LOOK = Object.freeze({
  radiusPx: 4.5,
  rimPx: 1.5,
  glowPx: 17,
  core: "#FFF3C4",
  gold: "#FFC02E",
  rim: "#8A4B08",
  glow: "#FFC04A",
  /** Strength of a point on the far side of the tree, seen through it. */
  farSide: 0.45,
});
export const CHRISTMAS_OWN_POINT_PRESETS: Readonly<Record<LightPresetId, Readonly<{ glow: number; glowCover: number }>>> = Object.freeze({
  DAY: Object.freeze({ glow: 0.7, glowCover: 0.8 }),
  NIGHT: Object.freeze({ glow: 0.75, glowCover: 0.15 }),
});

/** three.js name of the points' mesh (test selector). */
export const CHRISTMAS_OWN_POINTS_NAME = "christmas-own-points";
