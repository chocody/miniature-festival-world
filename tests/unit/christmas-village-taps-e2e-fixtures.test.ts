// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_SCENE_OBJECT_NAMES } from "../../src/components/canvas3d/christmas/christmasSceneNames";
import { SCENE_OBJECT_NAMES } from "../../src/components/canvas3d/sceneObjectNames";
import { SCENE_TAP_REACTIONS, SKY_LAUNCH_GIMMICKS } from "../../src/config/gimmicks.config";
import {
  CHRISTMAS_E2E_EFFECT_NAMES,
  CHRISTMAS_E2E_GROUND_NAME,
  CHRISTMAS_E2E_PROP_TAP_PREFIX,
  CHRISTMAS_E2E_VILLAGE_GIMMICKS,
  CHRISTMAS_E2E_VILLAGE_TAP_PREFIXES,
} from "../e2e/fixtures/christmasVillageTapFixtures";

describe("christmas village taps e2e fixtures (MFW-114)", () => {
  it("VF1 every literal equals its app constant", () => {
    expect(CHRISTMAS_E2E_PROP_TAP_PREFIX).toBe(SCENE_OBJECT_NAMES.propTapPrefix);
    for (const kind of ["house", "tree", "lamp"] as const) {
      expect(CHRISTMAS_E2E_VILLAGE_TAP_PREFIXES[kind]).toBe(`${SCENE_OBJECT_NAMES.propTapPrefix}${kind}-`);
    }
    expect(CHRISTMAS_E2E_GROUND_NAME).toBe(CHRISTMAS_SCENE_OBJECT_NAMES.ground);
    expect(CHRISTMAS_E2E_VILLAGE_GIMMICKS.house).toBe(SCENE_TAP_REACTIONS.house.gimmick);
    expect(CHRISTMAS_E2E_VILLAGE_GIMMICKS.tree).toBe(SCENE_TAP_REACTIONS.tree.gimmick);
    expect(CHRISTMAS_E2E_VILLAGE_GIMMICKS.lamp).toBe(SCENE_TAP_REACTIONS.lamp.gimmick);
    expect(CHRISTMAS_E2E_VILLAGE_GIMMICKS.ground).toBe(SKY_LAUNCH_GIMMICKS.firework);
    expect(CHRISTMAS_E2E_EFFECT_NAMES.windowGlows).toBe(SCENE_OBJECT_NAMES.windowGlows);
    expect(CHRISTMAS_E2E_EFFECT_NAMES.lampGlows).toBe(SCENE_OBJECT_NAMES.lampGlows);
    expect(CHRISTMAS_E2E_EFFECT_NAMES.fireworks).toBe(SCENE_OBJECT_NAMES.fireworks);
  });
});
