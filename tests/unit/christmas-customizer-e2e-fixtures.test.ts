// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ORNAMENT_DESIGN_USERDATA_KEY } from "../../src/components/models/christmas/OrnamentModel";
import { CHRISTMAS_HERO_OBJECT_NAME } from "../../src/components/canvas3d/christmas/christmasHero";
import { SCENE_OBJECT_NAMES } from "../../src/components/canvas3d/sceneObjectNames";
import { ORNAMENT_DESIGN_LABELS } from "../../src/config/customizer.config";
import { CHRISTMAS_COPY } from "../../src/config/events/christmas.copy";
import { CHRISTMAS_HERO } from "../../src/config/events/christmas.hero.config";
import { CUSTOMIZE_ROTATE_STEP_RADIANS, CUSTOMIZE_ZOOM_STEP_SCALE } from "../../src/config/interaction.config";
import { ORNAMENT_DESIGN_IDS } from "../../src/config/ornamentDesigns.config";
import { ornamentDesignUrl } from "../../src/config/ornamentModels.config";
import {
  E2E_HERO_BASE_SCALE,
  E2E_HERO_OBJECT_NAME,
  E2E_ORNAMENT_BODY_NAME,
  E2E_ORNAMENT_DESIGN_IDS,
  E2E_ORNAMENT_DESIGN_LABELS,
  E2E_ORNAMENT_GROUP_LABEL,
  E2E_ORNAMENT_USERDATA_KEY,
  E2E_ROTATE_RIGHT_LABEL,
  E2E_ROTATE_STEP_RAD,
  E2E_STOCKING_FULL_URL,
  E2E_ZOOM_IN_LABEL,
  E2E_ZOOM_STEP,
} from "../e2e/fixtures/christmasCustomizerFixtures";

describe("christmas customizer e2e fixtures (MFW-106)", () => {
  it("FX1 every literal equals its app source", () => {
    expect([...E2E_ORNAMENT_DESIGN_IDS]).toEqual([...ORNAMENT_DESIGN_IDS]);
    expect(E2E_ORNAMENT_DESIGN_LABELS).toEqual(ORNAMENT_DESIGN_LABELS);
    expect(E2E_ORNAMENT_GROUP_LABEL).toBe(CHRISTMAS_COPY.customizer.designGroupLabel);
    expect(E2E_ROTATE_RIGHT_LABEL).toBe(CHRISTMAS_COPY.customizer.rotateRight);
    expect(E2E_ZOOM_IN_LABEL).toBe(CHRISTMAS_COPY.customizer.zoomIn);
    expect(E2E_HERO_OBJECT_NAME).toBe(CHRISTMAS_HERO_OBJECT_NAME);
    expect(E2E_ORNAMENT_BODY_NAME).toBe(SCENE_OBJECT_NAMES.ornamentDesignBody);
    expect(E2E_ORNAMENT_USERDATA_KEY).toBe(ORNAMENT_DESIGN_USERDATA_KEY);
    expect(E2E_STOCKING_FULL_URL).toBe(ornamentDesignUrl("stocking_01", "full"));
    expect(E2E_HERO_BASE_SCALE).toBe(CHRISTMAS_HERO.baseScale);
    expect(E2E_ROTATE_STEP_RAD).toBe(CUSTOMIZE_ROTATE_STEP_RADIANS);
    expect(E2E_ZOOM_STEP).toBe(CUSTOMIZE_ZOOM_STEP_SCALE);
  });
});
