/** Literals mirror app constants (no src/ imports, like christmasCustomizerFixtures.ts); new-year-customizer-e2e-fixtures.test.ts pins each one. */

/** = newYearConfig.id */
export const E2E_NEW_YEAR_EVENT_ID = "new_year" as const;
/** = STAR_DESIGN_IDS (display order) */
export const E2E_STAR_DESIGN_IDS = ["star_classic_01", "star_sparkle_01", "star_comet_01"] as const;
/** = STAR_DESIGN_LABELS (accessible names) */
export const E2E_STAR_DESIGN_LABELS: Readonly<Record<(typeof E2E_STAR_DESIGN_IDS)[number], string>> = {
  star_classic_01: "ดาวคลาสสิก",
  star_sparkle_01: "ดาวประกาย",
  star_comet_01: "ดาวหาง",
};
/** = NEW_YEAR_COPY.customizer.designGroupLabel */
export const E2E_STAR_GROUP_LABEL = "แบบดาว";
/** = NEW_YEAR_COPY.customizer.rotateRight */
export const E2E_NEW_YEAR_ROTATE_RIGHT_LABEL = "หมุนขวา";
/** = NEW_YEAR_COPY.customizer.zoomIn */
export const E2E_NEW_YEAR_ZOOM_IN_LABEL = "ซูมเข้า";
/** = NEW_YEAR_COPY.create.start */
export const E2E_NEW_YEAR_START_CREATE_LABEL = "แต่งดาวแห่งการเริ่มต้น";
/** = NEW_YEAR_HERO_OBJECT_NAME */
export const E2E_NEW_YEAR_HERO_OBJECT_NAME = "new-year-hero-star";
/** = SCENE_OBJECT_NAMES.starDesignBody */
export const E2E_STAR_BODY_NAME = "star-design-body";
/** = STAR_DESIGN_USERDATA_KEY */
export const E2E_STAR_USERDATA_KEY = "starDesign";
/** = NEW_YEAR_HERO.baseScale */
export const E2E_NEW_YEAR_HERO_BASE_SCALE = 1.2;
/** = starDesignUrl("star_classic_01", "full") */
export const E2E_CLASSIC_FULL_URL = "/models/new-year/star_classic_01.full.glb";
/** = NEW_YEAR_SCENE_CANVAS_LABEL */
export const E2E_NEW_YEAR_SCENE_CANVAS_LABEL = "Orthographic New Year sky scene";
/** = ZONE_ITEM_CAP */
export const E2E_NEW_YEAR_BAND_LIMIT = 80;
