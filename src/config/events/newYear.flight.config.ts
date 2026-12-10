import { EFFECT_POOL_CAPS, type RenderTier } from "@/config/performance.config";
import type { SparkleLook } from "@/core/effects/sparkleCurves";
import type { HangMotionConfig } from "@/core/effects/treeHangMotion";
import { NEW_YEAR_BACKGROUND_STAR_MATERIAL, NEW_YEAR_PLAZA } from "./newYear.look.config";

/*
 * MFW-142 (story 17-17): the New Year star flight — it rises from the plaza to its slot with a pooled sparkle trail, twinkles on
 * arrival, and a server move bumps it. Three-free. The feel values are DRAFT (MFW-142 loop decision, not yet reviewed by the owner;
 * spec silent): the MFW-108 flight values as literals (open questions 1-5 in docs/follow-ups.md). The motion machine, the `sparkle`
 * pool kind with its per-tier caps and the sparkle curves are the MFW-108 ones (open question 83: reused, not forked).
 */

/**
 * The star's motion. DRAFT feel: flight 800 ms, a server move 500 ms with a 0.3 hop, a twinkle of 35 % over 1.2 s. `outward: 1` and
 * `lift: 0` are technical: the New Year star reads `frame.out` as the remaining fraction of the plaza-to-slot path (1 at the plaza,
 * 0 at the slot). `swing` is the arrival twinkle: `swingRad` is a relative scale change, not an angle.
 */
export const NEW_YEAR_STAR_MOTION: HangMotionConfig = Object.freeze({
  flight: Object.freeze({ durationMs: 800, outward: 1, lift: 0 }),
  move: Object.freeze({ durationMs: 500, hopHeight: 0.3 }),
  swing: Object.freeze({ amplitudeRad: 0.35, periodMs: 600, decayMs: 400, durationMs: 1200 }),
});

/** The trail and arrival sparkle. DRAFT (MFW-142 loop decision, not yet reviewed by the owner). */
export const NEW_YEAR_STAR_SPARKLE_LOOK: SparkleLook = Object.freeze({
  durationMs: 700,
  burstRadius: 0.5,
  particleSize: 0.05,
  reducedMotionHoldMs: 600,
});

/** Technical: the sparkle draws with the background-star material (the same shader program as that InstancedMesh). */
export const NEW_YEAR_STAR_SPARKLE_MATERIAL = NEW_YEAR_BACKGROUND_STAR_MATERIAL;

/** Object name of the sparkle mesh (technical). */
export const NEW_YEAR_STAR_SPARKLE_NAME = "new-year-star-sparkle";

/** The flight starts on the plaza floor under the slot (DRAFT, open question 3). */
export const NEW_YEAR_STAR_FLIGHT_ORIGIN_Y = NEW_YEAR_PLAZA.groundY;

/** Derived: the gap between trail bursts, so one flight keeps the tier's sparkle cap alive (no new number). */
export function newYearStarTrailIntervalMs(tier: RenderTier): number {
  return NEW_YEAR_STAR_SPARKLE_LOOK.durationMs / EFFECT_POOL_CAPS[tier].sparkle;
}
