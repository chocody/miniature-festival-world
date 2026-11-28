/** Literals mirror app constants (no src/ imports, like sceneProbe.ts); christmas-customizer-e2e-fixtures.test.ts pins each one. */

/** = ORNAMENT_DESIGN_IDS (display order) */
export const E2E_ORNAMENT_DESIGN_IDS = ["ball_01", "star_01", "bow_01", "bell_01", "stocking_01", "gift_01"] as const;
/** = ORNAMENT_DESIGN_LABELS (accessible names) */
export const E2E_ORNAMENT_DESIGN_LABELS: Readonly<Record<(typeof E2E_ORNAMENT_DESIGN_IDS)[number], string>> = {
  ball_01: "ลูกบอล",
  star_01: "ดาว",
  bow_01: "โบว์",
  bell_01: "กระดิ่ง",
  stocking_01: "ถุงเท้า",
  gift_01: "ของขวัญ",
};
/** = CHRISTMAS_COPY.customizer.designGroupLabel */
export const E2E_ORNAMENT_GROUP_LABEL = "แบบของประดับ";
/** = CHRISTMAS_COPY.customizer.rotateRight */
export const E2E_ROTATE_RIGHT_LABEL = "หมุนขวา";
/** = CHRISTMAS_COPY.customizer.zoomIn */
export const E2E_ZOOM_IN_LABEL = "ซูมเข้า";
/** = CHRISTMAS_HERO_OBJECT_NAME */
export const E2E_HERO_OBJECT_NAME = "christmas-hero-ornament";
/** = SCENE_OBJECT_NAMES.ornamentDesignBody */
export const E2E_ORNAMENT_BODY_NAME = "ornament-design-body";
/** = ORNAMENT_DESIGN_USERDATA_KEY */
export const E2E_ORNAMENT_USERDATA_KEY = "ornamentDesign";
/** = ornamentDesignUrl("stocking_01", "full") */
export const E2E_STOCKING_FULL_URL = "/models/christmas/stocking_01.full.glb";
/** = CHRISTMAS_HERO.baseScale */
export const E2E_HERO_BASE_SCALE = 1;
/** = CUSTOMIZE_ROTATE_STEP_RADIANS */
export const E2E_ROTATE_STEP_RAD = Math.PI / 4;
/** = CUSTOMIZE_ZOOM_STEP_SCALE */
export const E2E_ZOOM_STEP = 1.25;
