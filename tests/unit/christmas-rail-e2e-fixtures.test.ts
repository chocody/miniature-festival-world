// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_SCENE_OBJECT_NAMES } from "../../src/components/canvas3d/christmas/christmasSceneNames";
import { CHRISTMAS_TREE_BAND_METRICS } from "../../src/components/canvas3d/christmas/christmasCamera";
import { CHRISTMAS_TREE_RAIL_COPY } from "../../src/config/events/christmas.copy";
import { CHRISTMAS_TREE } from "../../src/config/events/christmas.tree.config";
import { ZONE_STREAM_LOAD_RADIUS } from "../../src/config/world.config";
import { treeTierGeometry } from "../../src/core/world/growingTree";
import * as F from "../e2e/fixtures/christmasRailFixtures";

describe("christmas rail e2e fixtures (MFW-174)", () => {
  it("RE1 the literals equal their app values", () => {
    const m = CHRISTMAS_TREE_BAND_METRICS;
    expect(F.CHRISTMAS_E2E_RAIL_NAME).toBe(CHRISTMAS_TREE_RAIL_COPY.label);
    expect(F.e2eRailValueText(5, 40)).toBe(CHRISTMAS_TREE_RAIL_COPY.value(5, 40));
    expect(F.CHRISTMAS_E2E_LOAD_RADIUS).toBe(ZONE_STREAM_LOAD_RADIUS);
    expect(CHRISTMAS_SCENE_OBJECT_NAMES).toMatchObject(F.CHRISTMAS_E2E_TREE_NAMES);
    expect(F.CHRISTMAS_E2E_CROWN_HEIGHT).toBe(m.crownBandHeight);
    expect(F.CHRISTMAS_E2E_TRUNK_HEIGHT).toBe(m.crownBaseY - m.groundY);
    const tier = CHRISTMAS_TREE.crownTiers.length;
    const step = treeTierGeometry(CHRISTMAS_TREE, tier, 9).baseY - treeTierGeometry(CHRISTMAS_TREE, tier + 1, 9).baseY;
    expect(F.CHRISTMAS_E2E_SKIRT_TIER_HEIGHT).toBeCloseTo(step, 6);
  });
});
