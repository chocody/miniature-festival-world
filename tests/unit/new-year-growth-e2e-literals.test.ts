// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_RISE_GROUP_NAME } from "@/components/canvas3d/newYear/newYearSceneNames";
import { SKY_ROW_PITCH } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_E2E_SKY_RISE_GROUP_NAME, NEW_YEAR_E2E_SKY_ROW_PITCH } from "../e2e/fixtures/newYearGrowthFixtures";

describe("new year growth e2e literals (MFW-143)", () => {
  it("LNG1 the literals equal the app constants", () => {
    expect(NEW_YEAR_E2E_SKY_ROW_PITCH).toBe(SKY_ROW_PITCH);
    expect(NEW_YEAR_E2E_SKY_RISE_GROUP_NAME).toBe(NEW_YEAR_SKY_RISE_GROUP_NAME);
  });
});
