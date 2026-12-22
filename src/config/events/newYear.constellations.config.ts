import type { RenderTier } from "@/config/performance.config";
import type { MatteMaterialSpec } from "@/config/scene.config";
import { ZONE_ITEM_CAP } from "@/config/world.config";
import { NEW_YEAR_BACKGROUND_STAR_MATERIAL } from "./newYear.look.config";

/*
 * MFW-150 (story 17-25): faint constellation lines that join the stars of a sky zone. Three-free and React-free.
 * The line LOOK (colour, brightness, opacity) is DRAFT: the spec is silent, so the lines reuse the background-star material until
 * the owner reviews the screenshots. The lines are not transparent: a transparent material would add a shader program variant.
 */

export interface NewYearConstellationTier {
  /** Whether the zone lines are mounted at all. */
  readonly lines: boolean;
}

/**
 * Lines per tier. DRAFT (MFW-178): off on every tier. Over a sky full of scattered stars the lines, also when dimmed, read as a net
 * and pull the eye from the stars. Setting HIGH and MEDIUM to true brings them back; LOW never draws them (the 17-25 AC).
 */
export const NEW_YEAR_CONSTELLATION_TIERS: Readonly<Record<RenderTier, Readonly<NewYearConstellationTier>>> = Object.freeze({
  HIGH: Object.freeze({ lines: false }),
  MEDIUM: Object.freeze({ lines: false }),
  LOW: Object.freeze({ lines: false }),
});

/** Technical: n stars give at most n - 1 links (each star but the oldest links to an earlier one). */
export const CONSTELLATION_LINE_SEGMENT_CAPACITY: number = ZONE_ITEM_CAP - 1;

/** DRAFT look: the background-star material (same object). */
export const NEW_YEAR_CONSTELLATION_LINE_MATERIAL: MatteMaterialSpec = NEW_YEAR_BACKGROUND_STAR_MATERIAL;
