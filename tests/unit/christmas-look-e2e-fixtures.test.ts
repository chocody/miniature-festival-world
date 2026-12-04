// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHRISTMAS_SCENE_OBJECT_NAMES } from "../../src/components/canvas3d/christmas/christmasSceneNames";
import { CHRISTMAS_LIGHT_PRESETS } from "../../src/config/events/christmas.look.config";
import { LIGHT_PRESET_IDS } from "../../src/config/look.config";
import {
  CHRISTMAS_E2E_DAY_NIGHT_TOGGLE_TEST_ID,
  CHRISTMAS_E2E_RING_PATH_NAME,
  CHRISTMAS_E2E_SCENE_BACKGROUND_RGB,
} from "../e2e/fixtures/christmasLookFixtures";

const hexToRgb = (hex: string) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;

describe("christmas look e2e fixtures (MFW-102)", () => {
  it("LF1 every literal equals its app value", () => {
    expect(CHRISTMAS_E2E_RING_PATH_NAME).toBe(CHRISTMAS_SCENE_OBJECT_NAMES.ringPath);
    expect(Object.keys(CHRISTMAS_E2E_SCENE_BACKGROUND_RGB)).toEqual([...LIGHT_PRESET_IDS]);
    for (const id of LIGHT_PRESET_IDS) {
      expect(CHRISTMAS_E2E_SCENE_BACKGROUND_RGB[id], id).toBe(hexToRgb(CHRISTMAS_LIGHT_PRESETS[id].background));
    }
    const source = readFileSync(join(__dirname, "../../src/components/ui/DayNightSwitch.tsx"), "utf8");
    expect(source).toContain(`data-testid="${CHRISTMAS_E2E_DAY_NIGHT_TOGGLE_TEST_ID}"`);
  });
});
