// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE_OVERVIEW_COPY } from "../../src/config/events/christmas.copy";
import { CHRISTMAS_OVERVIEW, CHRISTMAS_OWN_POINTS_NAME } from "../../src/config/events/christmas.overview.config";
import { CHRISTMAS_STAR_HEIGHT } from "../../src/config/events/christmas.scene.config";
import { CHRISTMAS_TREE_BAND_METRICS } from "../../src/components/canvas3d/christmas/christmasCamera";
import { bandFocusDepth, treeTopY } from "../../src/core/camera/treeRig";
import {
  CHRISTMAS_E2E_BAND_2_MIDDLE_Y,
  CHRISTMAS_E2E_OVERVIEW_BUTTON_NAME,
  CHRISTMAS_E2E_OVERVIEW_VILLAGE_RADIUS,
  CHRISTMAS_E2E_OWN_POINTS_NAME,
  CHRISTMAS_E2E_STAR_TIP_Y,
} from "../e2e/fixtures/christmasOverviewFixtures";

describe("christmas overview e2e fixtures (MFW-173)", () => {
  it("OE1 the literals equal their app values", () => {
    expect(CHRISTMAS_E2E_OVERVIEW_BUTTON_NAME).toBe(CHRISTMAS_TREE_OVERVIEW_COPY.button);
    expect(CHRISTMAS_E2E_OWN_POINTS_NAME).toBe(CHRISTMAS_OWN_POINTS_NAME);
    expect(CHRISTMAS_E2E_OVERVIEW_VILLAGE_RADIUS).toBe(CHRISTMAS_OVERVIEW.villageRadius);
    for (const n of [1, 5] as const) {
      expect(CHRISTMAS_E2E_STAR_TIP_Y[n]).toBeCloseTo(treeTopY(CHRISTMAS_TREE_BAND_METRICS, n) + CHRISTMAS_STAR_HEIGHT, 2);
    }
    const m = CHRISTMAS_TREE_BAND_METRICS;
    expect(CHRISTMAS_E2E_BAND_2_MIDDLE_Y).toBeCloseTo(treeTopY(m, 5) - bandFocusDepth(m, 5, 2), 2);
  });
});
