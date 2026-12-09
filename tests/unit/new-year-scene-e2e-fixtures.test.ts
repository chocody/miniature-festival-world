// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SCENE_OBJECT_NAMES } from "../../src/components/canvas3d/newYear/newYearSceneNames";
import { NEW_YEAR_VILLAGE_OBJECT_NAMES } from "../../src/components/canvas3d/newYear/newYearVillageLayout";
import { NEW_YEAR_LIGHT_PRESET, NEW_YEAR_LIGHT_PRESETS } from "../../src/config/events/newYear.look.config";
import {
  NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS,
  NEW_YEAR_PLAZA_FX_RENDER_BUDGETS,
  NEW_YEAR_VILLAGE_RENDER_BUDGETS,
} from "../../src/config/performance.config";
import {
  E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS,
  E2E_NEW_YEAR_SCENE_BACKGROUND_RGB,
  E2E_NEW_YEAR_SCENE_OBJECT_NAMES,
  E2E_NEW_YEAR_VILLAGE_OBJECT_NAMES,
} from "../e2e/fixtures/newYearSceneFixtures";

const hexToRgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

describe("new year scene e2e fixtures (MFW-135)", () => {
  it("FX1 every literal equals its app source", () => {
    expect(E2E_NEW_YEAR_SCENE_OBJECT_NAMES).toEqual(NEW_YEAR_SCENE_OBJECT_NAMES);
    expect(E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS).toBe(
      NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS.LOW.maxDrawCalls +
        NEW_YEAR_VILLAGE_RENDER_BUDGETS.LOW.maxDrawCalls +
        NEW_YEAR_PLAZA_FX_RENDER_BUDGETS.LOW.idleDrawCalls,
    );
    expect(E2E_NEW_YEAR_LOW_MAX_DRAW_CALLS).toBe(14);
    expect(E2E_NEW_YEAR_SCENE_BACKGROUND_RGB).toBe(hexToRgb(NEW_YEAR_LIGHT_PRESETS[NEW_YEAR_LIGHT_PRESET].background));
  });

  it("FX2 the village object names equal their app source (MFW-136)", () => {
    expect(E2E_NEW_YEAR_VILLAGE_OBJECT_NAMES).toEqual(NEW_YEAR_VILLAGE_OBJECT_NAMES);
  });
});
