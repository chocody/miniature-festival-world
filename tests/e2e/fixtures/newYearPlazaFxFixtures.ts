/** Literals mirror app constants (no src/ imports); new-year-plaza-fx-e2e-literals.test.ts pins each one (MFW-149). */

/** = NEW_YEAR_PLAZA_FX_OBJECT_NAMES */
export const E2E_NEW_YEAR_PLAZA_FX_NAMES = {
  launchpads: "new-year-launchpads",
  launchpadTapPrefix: "new-year-launchpad-tap-",
  sculptureTap: "new-year-sculpture-tap",
  groundTap: "new-year-ground-tap",
} as const;

/** = SCENE_OBJECT_NAMES.fireworks */
export const E2E_SCENE_FIREWORKS_NAME = "scene-fireworks";
/** = SCENE_OBJECT_NAMES.confetti */
export const E2E_SCENE_CONFETTI_NAME = "scene-confetti";
/** = NEW_YEAR_LAUNCHPADS.anglesDeg.length */
export const E2E_NEW_YEAR_LAUNCHPAD_COUNT = 4;

/** = SKY_PLANE_Z: the New Year ground takes a tap only in front of the sky plane (MFW-166). */
export const E2E_NEW_YEAR_SKY_PLANE_Z = -4;

/** MFW-148: = NEW_YEAR_FIREWORK_SHOW.intervalMs */
export const E2E_NEW_YEAR_FIREWORK_SHOW = { intervalMs: { HIGH: 950, MEDIUM: 1_400, LOW: 2_800 } } as const;
