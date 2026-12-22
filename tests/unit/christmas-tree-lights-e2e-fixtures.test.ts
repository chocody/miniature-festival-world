// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE_LIGHT_NAMES } from "../../src/config/events/christmas.lights.config";
import { CHRISTMAS_TREE } from "../../src/config/events/christmas.tree.config";
import { CHRISTMAS_TREE_LIGHT_TIERS, QUALITY_TIERS } from "../../src/config/performance.config";
import { treeGarlands } from "../../src/core/world/treeLights";
import { CHRISTMAS_E2E_TREE_BULB_COUNT, CHRISTMAS_E2E_TREE_LIGHT_NAMES } from "../e2e/fixtures/christmasTreeLightFixtures";

describe("christmas tree lights e2e fixtures (MFW-169)", () => {
  it("TE1 the literals equal their app values", () => {
    expect(CHRISTMAS_E2E_TREE_LIGHT_NAMES).toEqual(CHRISTMAS_TREE_LIGHT_NAMES);
    const swags = treeGarlands(CHRISTMAS_TREE, [12, 11, 10], 12).reduce((sum, g) => sum + g.swags, 0);
    for (const tier of QUALITY_TIERS) expect(swags * CHRISTMAS_TREE_LIGHT_TIERS[tier].bulbsPerSwag).toBe(CHRISTMAS_E2E_TREE_BULB_COUNT);
  });
});
