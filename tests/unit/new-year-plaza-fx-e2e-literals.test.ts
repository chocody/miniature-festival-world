// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_PLAZA_FX_OBJECT_NAMES } from "../../src/components/canvas3d/newYear/newYearSceneNames";
import { SCENE_OBJECT_NAMES } from "../../src/components/canvas3d/sceneObjectNames";
import { NEW_YEAR_FIREWORK_SHOW, NEW_YEAR_LAUNCHPADS } from "../../src/config/events/newYear.fx.config";
import { SKY_PLANE_Z } from "../../src/config/events/newYear.sky.config";
import {
  E2E_NEW_YEAR_FIREWORK_SHOW,
  E2E_NEW_YEAR_LAUNCHPAD_COUNT,
  E2E_NEW_YEAR_PLAZA_FX_NAMES,
  E2E_NEW_YEAR_SKY_PLANE_Z,
  E2E_SCENE_CONFETTI_NAME,
  E2E_SCENE_FIREWORKS_NAME,
} from "../e2e/fixtures/newYearPlazaFxFixtures";

describe("new year plaza fx e2e literals (MFW-149)", () => {
  it("LIT1 every literal equals its app source", () => {
    expect(E2E_NEW_YEAR_PLAZA_FX_NAMES).toEqual(NEW_YEAR_PLAZA_FX_OBJECT_NAMES);
    expect(E2E_SCENE_FIREWORKS_NAME).toBe(SCENE_OBJECT_NAMES.fireworks);
    expect(E2E_SCENE_CONFETTI_NAME).toBe(SCENE_OBJECT_NAMES.confetti);
    expect(E2E_NEW_YEAR_LAUNCHPAD_COUNT).toBe(NEW_YEAR_LAUNCHPADS.anglesDeg.length);
    expect(E2E_NEW_YEAR_FIREWORK_SHOW.intervalMs).toEqual(NEW_YEAR_FIREWORK_SHOW.intervalMs); // MFW-148
    expect(E2E_NEW_YEAR_SKY_PLANE_Z).toBe(SKY_PLANE_Z);
  });
});
