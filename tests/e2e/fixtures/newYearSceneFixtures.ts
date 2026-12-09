/** Literals mirror app constants (no src/ imports, like newYearCustomizerFixtures.ts); new-year-scene-e2e-fixtures.test.ts pins each one. */

/** = NEW_YEAR_SCENE_OBJECT_NAMES (MFW-135) */
export const E2E_NEW_YEAR_SCENE_OBJECT_NAMES = {
  ground: "new-year-plaza-ground",
  ringPath: "new-year-plaza-ring-path",
  plinth: "new-year-sculpture-plinth",
  sculpture: "new-year-sculpture-2027",
  skyGradient: "new-year-sky-gradient",
  backgroundStars: "new-year-background-stars",
} as const;

/** = NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS.LOW.maxDrawCalls */
export const E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS = 6;

/** = NEW_YEAR_LIGHT_PRESETS[NEW_YEAR_LIGHT_PRESET].background as a computed CSS colour (#2E3E63) */
export const E2E_NEW_YEAR_SCENE_BACKGROUND_RGB = "rgb(46, 62, 99)";
