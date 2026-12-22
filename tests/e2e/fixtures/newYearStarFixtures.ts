/** MFW-138 literals mirror app constants (no src/ imports); new-year-star-e2e-fixtures.test.ts pins each one. */

/** = NEW_YEAR_STARS_GROUP_NAME */
export const E2E_NEW_YEAR_STARS_GROUP_NAME = "new-year-stars";
/** newYearStarBatchName(d) = prefix + d */
export const E2E_NEW_YEAR_STAR_BATCH_PREFIX = "new-year-stars-";
/** = STAR_ZONES_USERDATA_KEY */
export const E2E_NEW_YEAR_STAR_ZONES_KEY = "starZones";
/** = STAR_SOURCE_USERDATA_KEY */
export const E2E_NEW_YEAR_STAR_SOURCE_KEY = "starSource";
/** = STAR_LOD_USERDATA_KEY */
export const E2E_NEW_YEAR_STAR_LOD_KEY = "starLod";
/**
 * Each star has its own rest scale (MFW-178): SKY_STAR_WORLD_SCALE x skyStarSize, Float32 as in the instance buffer. These are the first
 * instance of each batch while zone 6 is the current zone: slots 0, 1 and 2 of zone 6 (the fixture cycles the designs over the slots).
 */
export const E2E_NEW_YEAR_STAR_REST_SCALES: Readonly<Record<string, number>> = Object.freeze({
  "new-year-stars-star_classic_01": 0.12470493465662003,
  "new-year-stars-star_sparkle_01": 0.13611933588981628,
  "new-year-stars-star_comet_01": 0.13865111768245697,
});
/** = NEW_YEAR_STAR_TIERS[t].lod and skyStarZones({ zoneCount: 6, zone: 6 | 3 }, renderedZoneMax).join(",") */
export const E2E_NEW_YEAR_STAR_VIEWS = {
  HIGH: { lod: "medium", newest: "6,5,4", travelled: "3,2,4,1,5" },
  LOW: { lod: "low", newest: "6", travelled: "3" },
} as const;
/** The zone the perf check travels up to. */
export const E2E_NEW_YEAR_STARS_TRAVEL_ZONE = 3;
/** Every zone of the 6-zone sky (all served full). */
export const E2E_NEW_YEAR_ALL_ZONES: readonly number[] = Object.freeze([1, 2, 3, 4, 5, 6]);
/** = NEW_YEAR_STAR_RENDER_BUDGETS.LOW.maxDrawCalls (one per design, all three present) */
export const E2E_NEW_YEAR_STARS_LOW_DRAW_CALLS = 3;
/** = E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS (14, the empty-sky shell) + E2E_NEW_YEAR_STARS_LOW_DRAW_CALLS */
export const E2E_NEW_YEAR_STARS_LOW_MAX_DRAW_CALLS = 17;
/** = NEW_YEAR_STAR_RENDER_BUDGETS.LOW.maxTriangles */
export const E2E_NEW_YEAR_STARS_LOW_MAX_TRIANGLES = 8_000;
/** = KRATHONG_MODELS_READY_TIMEOUT_MS in tests/e2e/helpers/sceneProbe.ts (the model-ready wait). */
export const E2E_NEW_YEAR_STARS_READY_TIMEOUT_MS = 20_000;
/** Test only: how long the HIGH twinkle check polls for a shrunk star. */
export const E2E_NEW_YEAR_TWINKLE_TIMEOUT_MS = 15_000;
/** Test only: how long the reduced-motion check waits before reading the scales again. */
export const E2E_NEW_YEAR_STATIC_WAIT_MS = 1_000;
