/** MFW-150 literals mirror app constants (no src/ imports); new-year-constellation-e2e-fixtures.test.ts pins each one. */

/** = NEW_YEAR_CONSTELLATIONS_GROUP_NAME */
export const E2E_NEW_YEAR_CONSTELLATIONS_GROUP_NAME = "new-year-constellations";
/** newYearConstellationLinesName(zoneId) = prefix + zoneId */
export const E2E_NEW_YEAR_CONSTELLATION_PREFIX = "new-year-constellation-";
/** = CONSTELLATION_SEGMENTS_USERDATA_KEY */
export const E2E_NEW_YEAR_CONSTELLATION_SEGMENTS_KEY = "constellationSegments";
/** = skyZoneCapacity(NEW_YEAR_SKY) / 2: the stars of a half-full zone (the fixture serves the first slots). */
export const E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT = 32;
/** = skyZoneCapacity(NEW_YEAR_SKY) - 1: the links of a zone with every slot occupied (n stars give n - 1 links). */
export const E2E_NEW_YEAR_CONSTELLATION_FULL_SEGMENTS = 63;
