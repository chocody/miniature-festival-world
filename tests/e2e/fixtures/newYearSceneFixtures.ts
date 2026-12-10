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

/** = NEW_YEAR_VILLAGE_OBJECT_NAMES (MFW-136) */
export const E2E_NEW_YEAR_VILLAGE_OBJECT_NAMES = {
  root: "new-year-village",
  houseShells: "new-year-village-house-shells",
  houseRoofs: "new-year-village-house-roofs",
  houseWindows: "new-year-village-house-windows",
  pineTrunks: "new-year-village-pine-trunks",
  pineClumps: "new-year-village-pine-clumps",
  lampPosts: "new-year-village-lamp-posts",
  lampHeads: "new-year-village-lamp-heads",
  villagerBodies: "new-year-village-villager-bodies",
  villagerHeads: "new-year-village-villager-heads",
  villagerHats: "new-year-village-villager-hats",
} as const;

/**
 * = NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS.LOW.maxDrawCalls + NEW_YEAR_VILLAGE_RENDER_BUDGETS.LOW.maxDrawCalls
 * + NEW_YEAR_PLAZA_FX_RENDER_BUDGETS.LOW.idleDrawCalls (MFW-149: the launchpads)
 */
export const E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS = 14;

/** = NEW_YEAR_LIGHT_PRESETS[NEW_YEAR_LIGHT_PRESET].background as a computed CSS colour (#2E3E63) */
export const E2E_NEW_YEAR_SCENE_BACKGROUND_RGB = "rgb(46, 62, 99)";
