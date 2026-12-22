/**
 * MFW-174: literals of the navigator rail e2e (e2e never imports src/; tests/unit/christmas-rail-e2e-fixtures.test.ts keeps them equal to
 * the app's values).
 */
export const CHRISTMAS_E2E_RAIL_NAME = "เลื่อนดูต้นคริสต์มาส";
/** Bands loaded to either side of the band where the camera stays. */
export const CHRISTMAS_E2E_LOAD_RADIUS = 2;
/** The tree's tiers in the scene, and where the lowest crown tier begins (world units under the top of the tree). */
export const CHRISTMAS_E2E_TREE_NAMES = Object.freeze({ crown: "christmas-tree-crown", skirt: "christmas-tree-skirt" });
export const CHRISTMAS_E2E_CROWN_HEIGHT = 6;
export const CHRISTMAS_E2E_SKIRT_TIER_HEIGHT = 1.375;
/** Height of the lowest tier's base above the ground. */
export const CHRISTMAS_E2E_TRUNK_HEIGHT = 0.5;
export const e2eRailValueText = (band: number, bandCount: number): string => `ชั้นที่ ${band} จาก ${bandCount} นับจากยอด`;
