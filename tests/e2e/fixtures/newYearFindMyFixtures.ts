/*
 * MFW-144 (backlog 17.19) e2e literals for the New Year sky navigator and Find My. No src/ imports:
 * tests/unit/new-year-find-my-e2e-fixtures.test.ts pins each one to the app constants.
 */

/** = NEW_YEAR_COPY.zoneNav.vertical.up */
export const NEW_YEAR_E2E_NAV_UP = "ขึ้นไปบนท้องฟ้า";
/** = NEW_YEAR_COPY.zoneNav.vertical.down */
export const NEW_YEAR_E2E_NAV_DOWN = "ลงมาที่ลาน";
/** = MIN_TOUCH_TARGET_PX */
export const NEW_YEAR_E2E_NAV_MIN_TARGET_PX = 44;
/** = NEW_YEAR_COPY.myCreations status "found" */
export const NEW_YEAR_E2E_FIND_MY_FOUND = "พบดาวของคุณแล้ว";
/** = STAR_IDS_USERDATA_KEY (each star batch's creation ids) */
export const E2E_NEW_YEAR_STAR_IDS_KEY = "starIds";
/** The zone of the edge star: not the newest zone of the 6-zone fixture, so Find My must travel up. */
export const NEW_YEAR_E2E_FIND_MY_EDGE_ZONE = 2;
/** Slot 32 of the table: u = 88 / 4096, far enough from the zone centre that panX 0 puts it off screen (a pan is needed). */
export const NEW_YEAR_E2E_FIND_MY_EDGE_SLOT = 32;
/** The camera x that centres the edge star: skyCoordToWorld x of zone 2, slot 32. */
export const NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X = -2.966796875;
