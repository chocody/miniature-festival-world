// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { CHRISTMAS_SCENE_OBJECT_NAMES } from "@/components/canvas3d/christmas/christmasSceneNames";
import { bandHeight } from "@/core/world/growingTree";
import { CHRISTMAS_E2E_RISE_GROUP_NAME, CHRISTMAS_E2E_SKIRT_BAND_HEIGHT } from "../e2e/fixtures/christmasGrowthFixtures";

describe("christmas growth e2e literals (MFW-109)", () => {
  it("LG1 the literals equal the app constants", () => {
    expect(CHRISTMAS_E2E_SKIRT_BAND_HEIGHT).toBe(bandHeight(CHRISTMAS_TREE, 2));
    expect(CHRISTMAS_E2E_RISE_GROUP_NAME).toBe(CHRISTMAS_SCENE_OBJECT_NAMES.riseGroup);
  });
});
