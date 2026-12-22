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
/** Slot 51 of the table: u = 147 / 4096, the star nearest a side of the zone. At panX 0 it is off a phone, and past the pan clamp. */
export const NEW_YEAR_E2E_FIND_MY_EDGE_SLOT = 51;
/** The camera x that centres the edge star: skyCoordToWorld x of zone 2, slot 51. */
export const NEW_YEAR_E2E_FIND_MY_EDGE_PAN_X = -6.033447265625;
/** The rest scale of the edge star: SKY_STAR_WORLD_SCALE x its own size (skyStarSize), Float32 as in the instance buffer. */
export const NEW_YEAR_E2E_FIND_MY_EDGE_REST_SCALE = 0.15302154421806335;
/** = NEW_YEAR_FIND_MY_VIEW.zoom / the edge star's own size: how much closer Find My brings the camera (MFW-178). */
export const NEW_YEAR_E2E_FIND_MY_EDGE_ZOOM = 4.594941105886765;
