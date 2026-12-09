import type { LightPresetId } from "@/config/look.config";
import type { BlobShadowFanSpec } from "@/core/world/blobShadow";
import type { SnowfallSpec } from "@/core/world/snowfall";

/** MFW-123 falling snow (backlog 16.37, plan L16 D14). Type-only imports: the Christmas chunk stays off the river configs. */

/** Volume and motion of the snow over the plaza. DRAFT (loop decision): owner reviews from the MFW-123 screenshots. */
export const CHRISTMAS_SNOWFALL: SnowfallSpec = Object.freeze({
  volumeRadius: 6,
  topHeight: 6,
  fallPeriodMs: 12_000,
  swayRadius: 0.08,
  swayPeriodMs: 5_000,
  flakeRadius: 0.05,
});

/**
 * The flake shape: equal to the river's AMBIENT_MOTE_FAN (the soft mote). Copied as literals because the Christmas chunk may not
 * import `loyKrathong.*` configs; christmas.snow.config.test.ts pins the equality. Technical, not a product number.
 */
export const CHRISTMAS_SNOW_FAN: BlobShadowFanSpec = Object.freeze({ segments: 8, rings: 1, falloffExponent: 1 });

/** Flake colour and opacity per light preset. DRAFT art: owner reviews from the MFW-123 screenshots. */
export const CHRISTMAS_SNOWFALL_LOOK: Readonly<Record<LightPresetId, Readonly<{ color: string; opacity: number }>>> = Object.freeze({
  DAY: Object.freeze({ color: "#FFFFFF", opacity: 0.9 }),
  NIGHT: Object.freeze({ color: "#FFFFFF", opacity: 0.8 }),
});

/** three.js name of the snowfall mesh (test selector). */
export const CHRISTMAS_SNOWFALL_NAME = "christmas-snowfall";
