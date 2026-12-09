/** MFW-114: e2e literals of the Christmas village taps (no src/ imports; pinned by tests/unit/christmas-village-taps-e2e-fixtures.test.ts). */

/** = `${SCENE_OBJECT_NAMES.propTapPrefix}${kind}-` for the plaza's tap targets. */
export const CHRISTMAS_E2E_VILLAGE_TAP_PREFIXES = {
  house: "scene-prop-tap-house-",
  tree: "scene-prop-tap-tree-",
  lamp: "scene-prop-tap-lamp-",
} as const;

/** Every prop tap proxy (= SCENE_OBJECT_NAMES.propTapPrefix). */
export const CHRISTMAS_E2E_PROP_TAP_PREFIX = "scene-prop-tap-";

/** = CHRISTMAS_SCENE_OBJECT_NAMES.ground */
export const CHRISTMAS_E2E_GROUND_NAME = "christmas-snow-ground";

/** = SCENE_TAP_REACTIONS[house / tree / lamp].gimmick and SKY_LAUNCH_GIMMICKS.firework */
export const CHRISTMAS_E2E_VILLAGE_GIMMICKS = {
  house: "house-lights",
  tree: "tree-shake",
  lamp: "lamp-glow",
  ground: "firework",
} as const;

/** = SCENE_OBJECT_NAMES windowGlows / lampGlows / fireworks */
export const CHRISTMAS_E2E_EFFECT_NAMES = {
  windowGlows: "scene-window-glows",
  lampGlows: "scene-lamp-glows",
  fireworks: "scene-fireworks",
} as const;
