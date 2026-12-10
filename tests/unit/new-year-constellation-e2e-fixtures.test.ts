// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  CONSTELLATION_SEGMENTS_USERDATA_KEY,
  NEW_YEAR_CONSTELLATIONS_GROUP_NAME,
  newYearConstellationLinesName,
} from "../../src/components/canvas3d/newYear/newYearConstellationLines";
import { NEW_YEAR_SKY } from "../../src/config/events/newYear.sky.config";
import { skyZoneCapacity } from "../../src/core/world/constellationSky";
import {
  E2E_NEW_YEAR_CONSTELLATION_FULL_SEGMENTS,
  E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT,
  E2E_NEW_YEAR_CONSTELLATION_PREFIX,
  E2E_NEW_YEAR_CONSTELLATION_SEGMENTS_KEY,
  E2E_NEW_YEAR_CONSTELLATIONS_GROUP_NAME,
} from "../e2e/fixtures/newYearConstellationFixtures";

describe("new year constellation e2e fixtures (MFW-150)", () => {
  it("NCE1 each literal equals its app constant", () => {
    expect(E2E_NEW_YEAR_CONSTELLATIONS_GROUP_NAME).toBe(NEW_YEAR_CONSTELLATIONS_GROUP_NAME);
    expect(E2E_NEW_YEAR_CONSTELLATION_SEGMENTS_KEY).toBe(CONSTELLATION_SEGMENTS_USERDATA_KEY);
    expect(`${E2E_NEW_YEAR_CONSTELLATION_PREFIX}6`).toBe(newYearConstellationLinesName(6));
  });

  it("NCE2 half and full counts follow the slot capacity of the sky", () => {
    expect(E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT).toBe(skyZoneCapacity(NEW_YEAR_SKY) / 2);
    expect(E2E_NEW_YEAR_CONSTELLATION_FULL_SEGMENTS).toBe(skyZoneCapacity(NEW_YEAR_SKY) - 1);
  });
});
