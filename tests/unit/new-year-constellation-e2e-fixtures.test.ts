// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  NEW_YEAR_CONSTELLATIONS_GROUP_NAME,
  newYearConstellationLinesName,
} from "../../src/components/canvas3d/newYear/newYearConstellationLines";
import { NEW_YEAR_CONSTELLATION_TIERS } from "../../src/config/events/newYear.constellations.config";
import { NEW_YEAR_SKY } from "../../src/config/events/newYear.sky.config";
import { QUALITY_TIERS } from "../../src/config/performance.config";
import { skyZoneCapacity } from "../../src/core/world/constellationSky";
import {
  E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT,
  E2E_NEW_YEAR_CONSTELLATION_PREFIX,
  E2E_NEW_YEAR_CONSTELLATIONS_GROUP_NAME,
} from "../e2e/fixtures/newYearConstellationFixtures";

describe("new year constellation e2e fixtures (MFW-150)", () => {
  it("NCE1 each literal equals its app constant", () => {
    expect(E2E_NEW_YEAR_CONSTELLATIONS_GROUP_NAME).toBe(NEW_YEAR_CONSTELLATIONS_GROUP_NAME);
    expect(`${E2E_NEW_YEAR_CONSTELLATION_PREFIX}6`).toBe(newYearConstellationLinesName(6));
  });

  it("NCE3 the lines are off on every tier (MFW-178), which the e2e checks on HIGH and LOW", () => {
    for (const t of QUALITY_TIERS) expect(NEW_YEAR_CONSTELLATION_TIERS[t].lines, t).toBe(false);
  });

  it("NCE2 the half count follows the slot capacity of the sky", () => {
    expect(E2E_NEW_YEAR_CONSTELLATION_HALF_COUNT).toBe(skyZoneCapacity(NEW_YEAR_SKY) / 2);
  });
});
