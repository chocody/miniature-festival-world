/**
 * MFW-173: literals of the tree overview e2e (e2e never imports src/; tests/unit/christmas-overview-e2e-fixtures.test.ts keeps them equal
 * to the app's values).
 */
export const CHRISTMAS_E2E_OVERVIEW_BUTTON_NAME = "ดูต้นไม้ทั้งต้น";
export const CHRISTMAS_E2E_OWN_POINTS_NAME = "christmas-own-points";
/** Height of the star's tip above the ground (world units) per band count. */
export const CHRISTMAS_E2E_STAR_TIP_Y: Readonly<Record<1 | 5, number>> = Object.freeze({ 1: 7.133, 5: 23.633 });
/** Radius around the trunk the overview keeps in view (world units). */
export const CHRISTMAS_E2E_OVERVIEW_VILLAGE_RADIUS = 10;
/** Height of band 2's middle in a tree of 5 bands, for a tap target (world units). */
export const CHRISTMAS_E2E_BAND_2_MIDDLE_Y = 14.9375;
